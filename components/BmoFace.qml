import QtQuick
import QtQuick3D
import QtCore

// The open Island's face: the 3D Bmo drawn like the show, with flat fills,
// thin black ink and poses held on twos. It turns in volume, never like a card.
Item {
    id: face

    // The Island's controller, told the size of the sheet; null in a preview
    property var controller: null
    // The clip that loops: the first of these the model has
    property var clips: ["idle", "wave", "step"]
    // shortcut: the pipeline's output in ~/.local/share/heybmo/qml; ship the model in the plugin once it is final
    property url modelUrl: StandardPaths.writableLocation(StandardPaths.GenericDataLocation) + "/heybmo/qml/Bmo.qml"
    // Poses per second: 12 holds each pose two frames, like the show
    property int poseRate: 12
    property real inkWidth: 1.3
    property color inkColor: "#121212"
    // Ink thresholds: depth jump, colour change; boil: line wobble in pixels
    property real inkJump: 0.03
    property real inkHue: 0.08
    property real inkBoil: 0.8
    property int pose: 0

    readonly property int sheetWidth: 320
    readonly property int sheetHeight: 360
    implicitWidth: sheetWidth
    implicitHeight: sheetHeight

    property var timeline: null
    property real clipMs: 1000
    property real clock: 0

    Component.onCompleted: {
        controller?.setPowerMenuContentWidth(sheetWidth);
        controller?.setDestinationContentHeight("powermenu", sheetHeight);
        controller?.markVisualsReady("powermenu");
    }
    Component.onDestruction: controller?.setVisualsReady("powermenu", false)

    // The show's flat tones: each balsam material becomes a toon one
    Component {
        id: toonMaterial
        CustomMaterial {
            fragmentShader: Qt.resolvedUrl("toon.frag")
            property color baseColor: "white"
            property bool useMap: false
            property TextureInput baseMap: TextureInput {}
            property vector3d lightDir: Qt.vector3d(-0.4, 0.8, 0.45)
            property real lightTone: 1.45
            property real shadeTone: 0.42
            property real toned: 1.0
        }
    }
    function toonOf(m, cache, owner) {
        if (!m || m.baseColor === undefined)
            return m;
        if (!cache.has(m)) {
            const t = toonMaterial.createObject(owner, {
                "baseColor": m.baseColor,
                "useMap": !!m.baseColorMap,
                // Limbs stay one colour, like the show
                "toned": m.objectName === "Limb" ? 0.0 : 1.0
            });
            if (m.baseColorMap)
                t.baseMap.texture = m.baseColorMap;
            cache.set(m, t);
        }
        return cache.get(m);
    }
    function toonTree(node, cache, owner) {
        if (node.materials !== undefined && node.materials.length > 0) {
            const next = [];
            for (let i = 0; i < node.materials.length; i++)
                next.push(toonOf(node.materials[i], cache, owner));
            node.materials = next;
        }
        const kids = node.children ?? [];
        for (let i = 0; i < kids.length; i++)
            toonTree(kids[i], cache, owner);
    }

    // Toon fills, and one clip driven by the pose clock (balsam writes every clip running)
    function prepare(model) {
        toonTree(model, new Map(), model);
        const timelines = [];
        for (let i = 0; i < model.data.length; i++) {
            const o = model.data[i];
            if (o && o.keyframeGroups !== undefined && o.animations !== undefined)
                timelines.push(o);
        }
        const names = timelines.map(t => t.objectName);
        const want = clips.find(c => names.includes(c)) ?? names[0];
        for (const t of timelines) {
            for (let j = 0; j < t.animations.length; j++)
                t.animations[j].running = false;
            t.enabled = t.objectName === want;
            if (t.enabled) {
                clipMs = Math.max(1, t.endFrame - t.startFrame);
                t.currentFrame = t.startFrame;
                timeline = t;
            }
        }
    }

    Timer {
        interval: Math.round(1000 / face.poseRate)
        running: face.timeline !== null && face.visible
        repeat: true
        onTriggered: {
            face.clock = (face.clock + interval) % face.clipMs;
            face.pose++;
            face.timeline.currentFrame = face.timeline.startFrame + face.clock;
        }
    }

    View3D {
        anchors.fill: parent
        environment: SceneEnvironment {
            backgroundMode: SceneEnvironment.Transparent
            antialiasingMode: SceneEnvironment.SSAA
            antialiasingQuality: SceneEnvironment.High
            effects: [ink]
        }

        Effect {
            id: ink
            property real lineWidth: face.inkWidth
            property color inkColor: face.inkColor
            property real jumpAt: face.inkJump
            property real hueAt: face.inkHue
            property real boil: face.inkBoil
            property real seed: face.pose % 7
            passes: Pass {
                shaders: Shader {
                    stage: Shader.Fragment
                    shader: Qt.resolvedUrl("ink.frag")
                }
            }
        }

        PerspectiveCamera {
            position: Qt.vector3d(0, 150, 200)
            eulerRotation.x: -24
            clipNear: 50
            clipFar: 600
        }

        // The model is in metres, 1.27 high
        Node {
            scale: Qt.vector3d(100, 100, 100)
            eulerRotation.y: -25

            Loader3D {
                // The query skips QML's component cache, so each opening shows the latest export
                source: face.modelUrl + "?v=" + Date.now()
                onLoaded: face.prepare(item)
            }
        }
    }
}
