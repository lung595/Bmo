import QtQuick
import QtQuick3D
import QtCore

// The open Island's face: the 3D Bmo, one clip looping.
Item {
    id: face

    // The Island's controller, told the size of the sheet; null in a preview
    property var controller: null
    // The clip that loops: the first of these the model has
    property var clips: ["idle", "wave", "step"]

    readonly property int sheetWidth: 320
    readonly property int sheetHeight: 360
    implicitWidth: sheetWidth
    implicitHeight: sheetHeight

    Component.onCompleted: {
        controller?.setPowerMenuContentWidth(sheetWidth);
        controller?.setDestinationContentHeight("powermenu", sheetHeight);
        controller?.markVisualsReady("powermenu");
    }
    Component.onDestruction: controller?.setVisualsReady("powermenu", false)

    // balsam writes every clip running: keep one
    function playOne(model) {
        const timelines = [];
        for (let i = 0; i < model.data.length; i++) {
            const o = model.data[i];
            if (o && o.keyframeGroups !== undefined && o.animations !== undefined)
                timelines.push(o);
        }
        const names = timelines.map(t => t.objectName);
        const want = clips.find(c => names.includes(c)) ?? names[0];
        for (const t of timelines) {
            const on = t.objectName === want;
            t.enabled = on;
            for (let j = 0; j < t.animations.length; j++)
                t.animations[j].running = on;
        }
    }

    View3D {
        anchors.fill: parent
        environment: SceneEnvironment {
            backgroundMode: SceneEnvironment.Transparent
            antialiasingMode: SceneEnvironment.MSAA
            antialiasingQuality: SceneEnvironment.High
        }

        PerspectiveCamera {
            position: Qt.vector3d(0, 66, 200)
            eulerRotation.x: -2
            clipNear: 1
            clipFar: 2000
        }
        DirectionalLight {
            eulerRotation.x: -35
            eulerRotation.y: -30
            brightness: 1.5
        }
        DirectionalLight {
            eulerRotation.x: -15
            eulerRotation.y: 70
            brightness: 0.9
        }
        DirectionalLight {
            eulerRotation.x: -10
            eulerRotation.y: 150
            brightness: 0.5
        }

        // The model is in metres, 1.27 high
        Node {
            scale: Qt.vector3d(100, 100, 100)
            eulerRotation.y: -25

            // shortcut: loads the pipeline's output in ~/.local/share/bmo/qml; ship the model in the plugin once it is final
            Loader3D {
                // The query skips QML's component cache, so each opening shows the latest export
                source: StandardPaths.writableLocation(StandardPaths.GenericDataLocation) + "/bmo/qml/Bmo.qml?v=" + Date.now()
                onLoaded: face.playOne(item)
            }
        }
    }
}
