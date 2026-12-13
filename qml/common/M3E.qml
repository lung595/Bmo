pragma Singleton

import QtQuick
import qs.Common

// Material 3 Expressive's tokens for heyBMO's chat, cards and settings. The colour roles are the user's (DMS's
// matugen theme); the scales are the spec's own, not DMS's (its corners follow the shell's radius strength).
// Sources: m3.material.io (styles: color, shape, typography, motion; foundations: states, accessibility) and the
// M3E web components' values (@m3e/web 2.14.1: core.js, theme.js). Read as M3E.shape.medium, M3E.type.bodyMedium.size…
QtObject {
    // The colour roles (m3.material.io/styles/color/roles), named as M3 names them. A map, not properties:
    // `onPrimary` next to a `primary` property would parse as its change handler.
    readonly property var color: ({
            "primary": Theme.primary,
            "onPrimary": Theme.onPrimary,
            "primaryContainer": Theme.primaryContainer,
            "onPrimaryContainer": Theme.onPrimaryContainer,
            "secondary": Theme.secondary,
            // DMS has no onSecondary: its surface reads on secondary as matugen's on_secondary does, dark or light
            "onSecondary": Theme.surface,
            "secondaryContainer": Theme.secondaryContainer,
            "onSecondaryContainer": Theme.onSecondaryContainer,
            "tertiary": Theme.tertiary,
            "tertiaryContainer": Theme.tertiaryContainer,
            "onTertiaryContainer": Theme.onTertiaryContainer,
            "error": Theme.error,
            "onError": Theme.onError,
            "errorContainer": Theme.errorContainer,
            "onErrorContainer": Theme.onErrorContainer,
            "surface": Theme.surface,
            "onSurface": Theme.surfaceText,
            "onSurfaceVariant": Theme.surfaceVariantText,
            "surfaceDim": Theme.surfaceDim,
            "surfaceBright": Theme.surfaceBright,
            "surfaceContainerLowest": Theme.surfaceContainerLowest,
            "surfaceContainerLow": Theme.surfaceContainerLow,
            "surfaceContainer": Theme.surfaceContainer,
            "surfaceContainerHigh": Theme.surfaceContainerHigh,
            "surfaceContainerHighest": Theme.surfaceContainerHighest,
            "outline": Theme.outline,
            "outlineVariant": Theme.outlineVariant,
            "inverseSurface": Theme.inverseSurface,
            "inverseOnSurface": Theme.inverseOnSurface,
            "inversePrimary": Theme.inversePrimary,
            "scrim": Theme.scrimColor
        })

    // BMO's screen: his green as custom colour roles (m3.material.io/styles/color/advanced/define-new-colors) over
    // the user's, for what sits on the screen (the approval card's buttons, the tool chips, Stop)
    readonly property var bmo: Object.assign({}, color, {
        "primary": "#6fc596",
        "onPrimary": "#10241a",
        "secondary": "#9fe3bb",
        "secondaryContainer": "#2c5240",
        "onSecondaryContainer": "#b9f5cf",
        "error": "#ff8a80",
        "surfaceContainerLowest": "#172620",
        "surfaceContainer": "#21322a",
        "onSurface": "#b9f5cf",
        "onSurfaceVariant": "#b9f5cf",
        "outlineVariant": "#5e8f74"
    })

    // The corner radius scale (m3.material.io/styles/shape/corner-radius-scale), in px; full is half the height
    readonly property var shape: ({
            "none": 0,
            "extraSmall": 4,
            "small": 8,
            "medium": 12,
            "large": 16,
            "largeIncreased": 20,
            "extraLarge": 28,
            "extraLargeIncreased": 32,
            "extraExtraLarge": 48
        })
    function full(height) {
        return height / 2;
    }

    // The type scale (m3.material.io/styles/typography/type-scale-tokens): size and line height in px, scaled like
    // the rest of the shell by DMS's font scale (M3 sizes are sp); weight and its emphasized weight; tracking in px.
    // One family, the user's DMS font (M3E's plain and brand faces); mono for commands.
    readonly property string font: Theme.fontFamily
    readonly property string mono: Theme.monoFontFamily
    readonly property var type: {
        const s = Theme.fontScale || 1;
        const t = (size, line, weight, emphasized, tracking) => ({
                    "size": Math.round(size * s),
                    "line": Math.round(line * s),
                    "weight": weight,
                    "emphasized": emphasized,
                    "tracking": tracking
                });
        return {
            "displayLarge": t(57, 64, 400, 500, -0.25),
            "displayMedium": t(45, 52, 400, 500, 0),
            "displaySmall": t(36, 44, 400, 500, 0),
            "headlineLarge": t(32, 40, 400, 500, 0),
            "headlineMedium": t(28, 36, 400, 500, 0),
            "headlineSmall": t(24, 32, 400, 500, 0),
            "titleLarge": t(22, 28, 400, 500, 0),
            "titleMedium": t(16, 24, 500, 700, 0.15),
            "titleSmall": t(14, 20, 500, 700, 0.1),
            "bodyLarge": t(16, 24, 400, 500, 0.5),
            "bodyMedium": t(14, 20, 400, 500, 0.25),
            "bodySmall": t(12, 16, 400, 500, 0.4),
            "labelLarge": t(14, 20, 500, 700, 0.1),
            "labelMedium": t(12, 16, 500, 700, 0.5),
            "labelSmall": t(11, 16, 500, 700, 0.5)
        };
    }

    // The expressive motion scheme (m3.material.io/styles/motion/overview/specs): each spring as Compose gives it
    // (damping ratio, stiffness), and the web's stand-in, a duration and a cubic-bezier for a NumberAnimation
    // (easing.type: Easing.BezierSpline). Spatial springs move, resize and reshape, and overshoot; effects
    // springs fade and recolour, and do not.
    readonly property var motion: ({
            "fastSpatial": {
                "damping": 0.6,
                "stiffness": 800,
                "duration": 350,
                "curve": [0.42, 1.67, 0.21, 0.9, 1, 1]
            },
            "defaultSpatial": {
                "damping": 0.8,
                "stiffness": 380,
                "duration": 500,
                "curve": [0.38, 1.21, 0.22, 1, 1, 1]
            },
            "slowSpatial": {
                "damping": 0.8,
                "stiffness": 200,
                "duration": 650,
                "curve": [0.39, 1.29, 0.35, 0.98, 1, 1]
            },
            "fastEffects": {
                "damping": 1,
                "stiffness": 3800,
                "duration": 150,
                "curve": [0.31, 0.94, 0.34, 1, 1, 1]
            },
            "defaultEffects": {
                "damping": 1,
                "stiffness": 1600,
                "duration": 200,
                "curve": [0.34, 0.8, 0.34, 1, 1, 1]
            },
            "slowEffects": {
                "damping": 1,
                "stiffness": 800,
                "duration": 300,
                "curve": [0.34, 0.88, 0.34, 1, 1, 1]
            }
        })
    // The easing and duration tokens M3 keeps for transitions that are not springs (a page, a fade in a sequence)
    readonly property var easing: ({
            "emphasized": [0.05, 0, 2 / 15, 0.06, 1 / 6, 0.4, 5 / 24, 0.82, 0.25, 1, 1, 1],
            "emphasizedDecelerate": [0.05, 0.7, 0.1, 1, 1, 1],
            "emphasizedAccelerate": [0.3, 0, 0.8, 0.15, 1, 1],
            "standard": [0.2, 0, 0, 1, 1, 1],
            "standardDecelerate": [0, 0, 0, 1, 1, 1],
            "standardAccelerate": [0.3, 0, 1, 1, 1, 1]
        })
    readonly property var duration: ({
            "short1": 50,
            "short2": 100,
            "short3": 150,
            "short4": 200,
            "medium1": 250,
            "medium2": 300,
            "medium3": 350,
            "medium4": 400,
            "long1": 450,
            "long2": 500,
            "long3": 550,
            "long4": 600,
            "extraLong1": 700,
            "extraLong2": 800,
            "extraLong3": 900,
            "extraLong4": 1000
        })

    // State layers (m3.material.io/foundations/interaction/states): the content's colour over its container at
    // these opacities; a disabled control's content and container fade to these. Focus: a 3 px ring in secondary,
    // 2 px outside the control.
    readonly property var state: ({
            "hover": 0.08,
            "focus": 0.1,
            "pressed": 0.1,
            "dragged": 0.16,
            "disabledContent": 0.38,
            "disabledContainer": 0.12,
            "focusRing": 3,
            "focusRingOffset": 2
        })
    // The container with its state layer: layer(Theme.surfaceContainer, Theme.surfaceText, M3E.state.hover)
    function layer(container, content, opacity) {
        return Qt.tint(container, Qt.alpha(content, opacity));
    }

    // Sizes in px (m3.material.io/foundations/designing/structure and the components' specs): the smallest target
    // a pointer or a finger gets (a smaller control keeps its look and grows its hit area), buttons and icon
    // buttons by size with their icons, a menu item, a chip, a plain tooltip's least height.
    readonly property var size: ({
            "target": 48,
            "buttonXS": 32,
            "buttonS": 40,
            "buttonM": 56,
            "iconXS": 20,
            "iconS": 24,
            "menuItem": 44,
            "chip": 32,
            "chipIcon": 18,
            "tooltip": 24
        })
}
