// Thin black ink, like the show: a line wherever the depth jumps
// (silhouettes, overlaps) and wherever the flat colour changes (part borders,
// and the box's edges, since each face has its own tone). The sampling wobbles
// a little at each pose, so the line boils like a drawing.

float linearDepth(vec2 uv)
{
    float n = CAMERA_PROPERTIES.x;
    float f = CAMERA_PROPERTIES.y;
    return n * f / (f - texture(DEPTH_TEXTURE, uv).r * (f - n));
}

float hash(vec2 p)
{
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void MAIN()
{
    // Boil: a slow wobble of up to about half a line, new at each pose
    vec2 cell = floor(INPUT_UV * 24.0) + vec2(seed, seed * 1.7);
    vec2 wob = (vec2(hash(cell), hash(cell + 19.3)) - 0.5) * boil / INPUT_SIZE;
    vec2 uv = INPUT_UV + wob;

    vec2 px = lineWidth / INPUT_SIZE;
    vec2 dx = vec2(px.x, 0.0);
    vec2 dy = vec2(0.0, px.y);

    vec4 c = texture(INPUT, INPUT_UV);
    vec4 cc = texture(INPUT, uv);
    float d = linearDepth(uv);
    float dl = linearDepth(uv - dx);
    float dr = linearDepth(uv + dx);
    float du = linearDepth(uv - dy);
    float dd = linearDepth(uv + dy);
    float near = min(d, min(min(dl, dr), min(du, dd)));

    // Silhouettes and overlaps: a jump, relative to the distance
    float jump = max(max(abs(dl - d), abs(dr - d)), max(abs(du - d), abs(dd - d))) / near;
    // Part borders and box edges: the flat colour changes
    float hue = max(max(distance(texture(INPUT, uv - dx), cc), distance(texture(INPUT, uv + dx), cc)),
                    max(distance(texture(INPUT, uv - dy), cc), distance(texture(INPUT, uv + dy), cc)));

    float edge = max(smoothstep(jumpAt * 0.5, jumpAt, jump), smoothstep(hueAt * 0.5, hueAt, hue));
    FRAGCOLOR = mix(c, vec4(inkColor.rgb, 1.0), edge);
}
