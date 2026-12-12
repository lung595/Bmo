// BMO's measurements, in body heights: the box (W wide, H high, D deep) on legs LEG high, the corners'
// rounding, how far the buttons stand out.

// ARM_Y: the arm sockets, at the middle of the O, this high above the box's bottom
var W = 0.667,
    H = 1.0,
    D = 0.5,
    LEG = 0.22,
    ARM_Y = 0.17,
    RND = 0.035,
    KEY_RAISE = 0.018;

// The compartment's two places for a battery, in the body's frame (x, height from the ground, depth)
var SLOTS = [
    [0, LEG + 0.54, -D / 2 + 0.04],
    [0, LEG + 0.38, -D / 2 + 0.04],
];

export { ARM_Y, D, H, KEY_RAISE, LEG, RND, SLOTS, W };
