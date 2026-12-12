import QtQuick
import QtQuick.Shapes
import qs.Common
import qs.Services
import qs.DCommon.Widgets
import "exchanges.mjs" as Exchanges

// The see-through strip under the composer: the numbers of the exchange shown (speed, tokens, cost, context),
// then the mic's warning, his voice on or off, the mic (its menu on a click) and the dictation language.
Rectangle {
    id: strip

    required property Client client
    property bool muted: false
    property bool micMenuOpen: false
    signal micMenuToggled
    signal langRequested(string lang)
    signal voiceToggled

    height: 34 + 14
    radius: 14
    color: Qt.alpha(Theme.surfaceText, 0.02)
    border.width: 1
    border.color: Qt.alpha(Theme.outline, 0.12)
    Row {
        anchors.left: parent.left
        anchors.leftMargin: 16
        anchors.bottom: parent.bottom
        height: 34
        spacing: 0
        Repeater {
            model: Exchanges.statSegments(strip.client.shown, strip.client.exchanges)
            Item {
                id: seg
                required property var modelData
                required property int index
                anchors.verticalCenter: parent.verticalCenter
                width: segRow.implicitWidth
                height: 20
                Row {
                    id: segRow
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 6
                    // a hairline between segments
                    Rectangle {
                        anchors.verticalCenter: parent.verticalCenter
                        visible: seg.index > 0
                        width: 1
                        height: 12
                        color: Qt.alpha(Theme.outline, 0.3)
                    }
                    Item {
                        visible: seg.index > 0
                        width: 6
                        height: 1
                    }
                    DIcon {
                        anchors.verticalCenter: parent.verticalCenter
                        visible: !!seg.modelData.icon
                        name: seg.modelData.icon ?? ""
                        size: 14
                        color: Theme.surfaceVariantText
                    }
                    // the context as a small ring that fills
                    Shape {
                        anchors.verticalCenter: parent.verticalCenter
                        visible: seg.modelData.ring !== undefined
                        width: 14
                        height: 14
                        preferredRendererType: Shape.CurveRenderer
                        ShapePath {
                            strokeColor: Qt.alpha(Theme.outline, 0.35)
                            strokeWidth: 2
                            fillColor: "transparent"
                            PathAngleArc {
                                centerX: 7
                                centerY: 7
                                radiusX: 5.5
                                radiusY: 5.5
                                startAngle: 0
                                sweepAngle: 360
                            }
                        }
                        ShapePath {
                            strokeColor: Theme.primary
                            strokeWidth: 2
                            fillColor: "transparent"
                            capStyle: ShapePath.RoundCap
                            PathAngleArc {
                                centerX: 7
                                centerY: 7
                                radiusX: 5.5
                                radiusY: 5.5
                                startAngle: -90
                                sweepAngle: 360 * Math.max(0.02, seg.modelData.ring ?? 0)
                            }
                        }
                    }
                    Text {
                        anchors.verticalCenter: parent.verticalCenter
                        text: seg.modelData.value
                        color: Theme.surfaceText
                        font.pixelSize: 12
                        font.weight: Font.DemiBold
                        font.features: {
                            "tnum": 1
                        }
                    }
                    Text {
                        anchors.verticalCenter: parent.verticalCenter
                        visible: seg.modelData.unit !== ""
                        text: seg.modelData.unit
                        color: Theme.surfaceVariantText
                        font.pixelSize: 11
                    }
                    Item {
                        width: 6
                        height: 1
                    }
                }
                HoverHandler {
                    id: segHover
                }
                // what the hover tells more, above the segment
                Rectangle {
                    visible: segHover.hovered
                    z: 10
                    y: -height - 12
                    width: tipText.implicitWidth + 16
                    height: 24
                    radius: 6
                    color: Theme.surfaceContainerHighest
                    border.width: 1
                    border.color: Qt.alpha(Theme.outline, 0.25)
                    Text {
                        id: tipText
                        anchors.centerIn: parent
                        text: seg.modelData.tip
                        color: Theme.surfaceText
                        font.pixelSize: 11
                    }
                }
            }
        }
    }
    Row {
        anchors.right: parent.right
        anchors.rightMargin: 12
        anchors.bottom: parent.bottom
        height: 34
        spacing: 8
        Text {
            anchors.verticalCenter: parent.verticalCenter
            visible: strip.client.warn !== ""
            text: strip.client.warn === "clip" ? "clipping: turn the mic down" : "mic too quiet: turn it up"
            color: Theme.error
            font.pixelSize: 12
            font.weight: Font.DemiBold
        }
        // his voice: on (Settings › Voice, Dictation or Always) or off; a click switches
        DIcon {
            anchors.verticalCenter: parent.verticalCenter
            readonly property bool on: strip.client.voice !== "off"
            name: on ? "record_voice_over" : "voice_over_off"
            size: 14
            color: !on ? Theme.surfaceVariantText : strip.client.voiceReady ? Theme.primary : Theme.error
            HoverHandler {
                id: voiceHover
                cursorShape: Qt.PointingHandCursor
            }
            TapHandler {
                onTapped: strip.voiceToggled()
            }
            Rectangle {
                visible: voiceHover.hovered
                z: 10
                anchors.right: parent.right
                y: -height - 12
                width: voiceTip.implicitWidth + 16
                height: 24
                radius: 6
                color: Theme.surfaceContainerHighest
                border.width: 1
                border.color: Qt.alpha(Theme.outline, 0.25)
                Text {
                    id: voiceTip
                    anchors.centerIn: parent
                    text: !strip.client.voiceReady ? "Voice not installed: run scripts/install-voice.sh" : ({
                            "off": "BMO's voice is off",
                            "dictation": "BMO speaks when you dictate",
                            "always": "BMO always speaks"
                        })[strip.client.voice] ?? ""
                    color: Theme.surfaceText
                    font.pixelSize: 11
                }
            }
        }
        // the mic: its name in the hover, so the numbers keep the room
        DIcon {
            anchors.verticalCenter: parent.verticalCenter
            name: strip.muted ? "mic_off" : "mic"
            size: 14
            color: strip.muted ? Theme.error : Theme.surfaceVariantText
            HoverHandler {
                id: micHover
                cursorShape: Qt.PointingHandCursor
            }
            TapHandler {
                onTapped: strip.micMenuToggled()
            }
            Rectangle {
                visible: micHover.hovered && !strip.micMenuOpen
                z: 10
                anchors.right: parent.right
                y: -height - 12
                width: micTip.implicitWidth + 16
                height: 24
                radius: 6
                color: Theme.surfaceContainerHighest
                border.width: 1
                border.color: Qt.alpha(Theme.outline, 0.25)
                Text {
                    id: micTip
                    anchors.centerIn: parent
                    text: AudioService.displayName(AudioService.source)
                    color: Theme.surfaceText
                    font.pixelSize: 11
                }
            }
        }
        Rectangle {
            anchors.verticalCenter: parent.verticalCenter
            width: langText.implicitWidth + 12
            height: 20
            radius: 5
            color: Theme.surfaceContainerHigh
            Text {
                id: langText
                anchors.centerIn: parent
                text: strip.client.lang.toUpperCase()
                color: Theme.surfaceText
                font.pixelSize: 11
                font.weight: Font.Bold
            }
            MouseArea {
                anchors.fill: parent
                cursorShape: Qt.PointingHandCursor
                onClicked: strip.langRequested(({
                        "fr": "en",
                        "en": "auto",
                        "auto": "fr"
                    })[strip.client.lang])
            }
        }
    }
}
