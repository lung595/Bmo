// Flat fills like the show: one tone per face direction, no gradient.
// The box's top is lighter and its side darker; limbs keep one colour.
// Lit by nothing: the colour goes out as emissive.

vec3 toLinear(vec3 c)
{
    return pow(c, vec3(2.2));
}

void MAIN()
{
    vec4 c = baseColor;
    if (useMap)
        c.rgb *= toLinear(texture(baseMap, UV0).rgb);
    float d = dot(normalize(VAR_WORLD_NORMAL), normalize(lightDir));
    float tone = d > 0.72 ? lightTone : (d > 0.12 ? 1.0 : shadeTone);
    BASE_COLOR = vec4(0.0, 0.0, 0.0, 1.0);
    METALNESS = 0.0;
    ROUGHNESS = 1.0;
    SPECULAR_AMOUNT = 0.0;
    EMISSIVE_COLOR = c.rgb * mix(1.0, tone, toned);
}
