// From BMO's body to the canvas: the camera (an orthographic view, yaw and pitch, with the line boil), the
// body's own frame (squash, roll, flip, lean, turn, then his place) and where the camera puts a pose on the sheet.
import { D } from "./dimensions.mjs";

// The camera: world (x right, y up, z toward the viewer) to canvas pixels
function view(o) {
    var cy = Math.cos(o.yaw),
        sy = Math.sin(o.yaw),
        cp = Math.cos(o.pitch),
        sp = Math.sin(o.pitch);
    var rv = function (v) {
        var x1 = v[0] * cy + v[2] * sy,
            z1 = -v[0] * sy + v[2] * cy;
        return [x1, v[1] * cp - z1 * sp, v[1] * sp + z1 * cp];
    };
    return {
        // key: what names the point for the boil (its place on his body); without one, its place in the world
        p: function (v, key) {
            var r = rv(v);
            // boil: each point wobbles a little at each pose, the same for every shape that shares it. A point of
            // his body is named by its place on him: its place in the world changes at every frame while he
            // moves, and the lines would boil at the screen's rate instead of the drawings'
            // (hash3's two numbers, worked out here: no array made for each point)
            var k = (o.boil || 0) * 2,
                q = Array.isArray(key) ? key : v,
                s = o.seed || 0,
                a = Math.sin(q[0] * 127.1 + q[1] * 311.7 + q[2] * 74.7 + s * 19.3) * 43758.5453,
                b = Math.sin(q[0] * 269.5 + q[1] * 183.3 + q[2] * 246.1 + s * 7.9) * 43758.5453;
            return [
                o.ox + o.s * r[0] + k * (a - Math.floor(a) - 0.5),
                o.oy - o.s * r[1] + k * (b - Math.floor(b) - 0.5),
            ];
        },
        depth: function (v) {
            return rv(v)[2];
        },
        facing: function (n) {
            return rv(n)[2] > 0.001;
        },
        // the unit vector that points at the viewer
        toward: [-sy * cp, sp, cy * cp],
    };
}

// The body: squash and stretch (sq along the height, sz along the depth, against the
// back), roll and then flip (forward > 0) about lines through the height fc above the
// ground under him (0 by default), lean about a line along x through pv (height,
// depth), a shift (height, depth), turn about y, then pos. inv and invDir go back from
// the world to the box's own frame.
function bodyXf(o) {
    var sq = o.sq || 1,
        sz = o.sz || 1,
        k = 1 / Math.sqrt(sq),
        kz = 1 / Math.sqrt(sz);
    var kx = k * kz,
        ky = sq * kz,
        zb = (-D / 2) * k;
    var lean = o.lean || 0,
        turn = o.turn || 0,
        roll = o.roll || 0,
        P = o.pos || [0, 0, 0],
        fc = o.fc || 0;
    var cf = Math.cos(o.flip || 0),
        sf = Math.sin(o.flip || 0);
    var pv = o.pv || [0, o.pivot === undefined ? -D / 2 : o.pivot],
        sh = o.shift || [0, 0];
    var cl = Math.cos(lean),
        sl = Math.sin(lean),
        ct = Math.cos(turn),
        st = Math.sin(turn),
        cr = Math.cos(roll),
        sr = Math.sin(roll);
    var r = function (v, py, pz, dy, dz, c) {
        var x = v[0] * cr - (v[1] - c) * sr,
            y0 = v[0] * sr + (v[1] - c) * cr;
        var y = y0 * cf - v[2] * sf + c,
            z = y0 * sf + v[2] * cf;
        var y1 = (y - py) * cl - (z - pz) * sl + py + dy,
            z1 = (y - py) * sl + (z - pz) * cl + pz + dz;
        return [x * ct + z1 * st, y1, -x * st + z1 * ct];
    };
    var ri = function (w, py, pz, dy, dz, c) {
        var x = w[0] * ct - w[2] * st,
            z1 = w[0] * st + w[2] * ct - dz - pz,
            y1 = w[1] - dy - py;
        var y = y1 * cl + z1 * sl + py - c,
            z = -y1 * sl + z1 * cl + pz;
        var y0 = y * cf + z * sf;
        return [x * cr + y0 * sr, -x * sr + y0 * cr + c, -y * sf + z * cf];
    };
    return {
        pt: function (q) {
            var w = r([q[0] * kx, q[1] * ky, zb + (q[2] * k - zb) * sz], pv[0], pv[1], sh[0], sh[1], fc);
            return [P[0] + w[0], P[1] + w[1], P[2] + w[2]];
        },
        dir: function (n) {
            return r(n, 0, 0, 0, 0, 0);
        },
        inv: function (w) {
            var q = ri([w[0] - P[0], w[1] - P[1], w[2] - P[2]], pv[0], pv[1], sh[0], sh[1], fc);
            return [q[0] / kx, q[1] / ky, (zb + (q[2] - zb) / sz) / k];
        },
        invDir: function (d) {
            var q = ri(d, 0, 0, 0, 0, 0);
            return [q[0] / kx, q[1] / ky, q[2] / (k * sz)];
        },
    };
}

// Where the camera puts the pose on a canvas of w by h: cam is the point looked at,
// the zoom, the pitch, and that point's shift on the sheet in pixels
var CAM0 = [0, 0, 0, 1, 0.3, 0, 0];
function frame(o, w, h, sheetW, sheetH) {
    var k = Math.min(w / sheetW, h / sheetH),
        c = o.cam || CAM0;
    o.yaw = -0.45;
    // camTilt: the mouse tilts him toward the viewer or away (the idle alone sets it)
    o.pitch = c[4] + (o.camTilt || 0);
    o.s = 190 * k * c[3];
    var r = view({ yaw: o.yaw, pitch: o.pitch, ox: 0, oy: 0, s: o.s }).p([c[0], c[1], c[2]]);
    o.ox = w / 2 + (c[5] - 17) * k - r[0];
    o.oy = h / 2 + (c[6] + 108) * k - r[1];
}

export { bodyXf, frame, view };
