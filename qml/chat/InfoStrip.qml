pragma ComponentBehavior: Bound

import QtQuick
import QtQuick.Shapes
import qs.Services
import qs.DCommon.Widgets
import "exchanges.mjs" as Exchanges
import "../common"

// The strip under the composer: the numbers of the exchange shown (speed, tokens, cost, context), then the mic's
// warning, his voice on or off, the mic (its menu on a click) and the dictation language.
Item {
    id: strip

    required property Client client
    property bool muted: false
    property bool micMenuOpen: false
    signal micMenuToggled
    signal langRequested(string lang)
    signal voiceToggled

    height: 34 + 14
    Row {
        id: stats
        anchors.left: parent.left
        anchors.leftMargin: 16
        anchors.bottom: parent.bottom
        height: 34
        spacing: 16
        Repeater {
            id: segs
            readonly property var list: Exchanges.statSegments(strip.client.shown, strip.client.exchanges)
            // by count: a streamed token leaves the segments (and the ring's Shape) in place
            model: list.length
            Item {
                id: seg
                required property int index
                readonly property var modelData: segs.list[index]
                anchors.verticalCenter: parent.verticalCenter
                width: segRow.implicitWidth
                height: 20
                Row {
                    id: segRow
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 4
                    DIcon {
                        anchors.verticalCenter: parent.verticalCenter
                        visible: !!seg.modelData.icon
                        name: seg.modelData.icon ?? ""
                        size: 18
                        color: M3E.color.onSurfaceVariant
                    }
                    // the context as a small ring that fills
                    Shape {
                        anchors.verticalCenter: parent.verticalCenter
                        visible: seg.modelData.ring !== undefined
                        width: 18
                        height: 18
                        preferredRendererType: Shape.CurveRenderer
                        ShapePath {
                            strokeColor: M3E.color.secondaryContainer
                            strokeWidth: 2.5
                            fillColor: "transparent"
                            PathAngleArc {
                                centerX: 9
                                centerY: 9
                                radiusX: 6.5
                                radiusY: 6.5
                                startAngle: 0
                                sweepAngle: 360
                            }
                        }
                        ShapePath {
                            strokeColor: M3E.color.primary
                            strokeWidth: 2.5
                            fillColor: "transparent"
                            capStyle: ShapePath.RoundCap
                            PathAngleArc {
                                centerX: 9
                                centerY: 9
                                radiusX: 6.5
                                radiusY: 6.5
                                startAngle: -90
                                sweepAngle: 360 * Math.max(0.02, seg.modelData.ring ?? 0)
                            }
                        }
                    }
                    M3Text {
                        anchors.verticalCenter: parent.verticalCenter
                        role: M3E.type.labelMedium
                        text: seg.modelData.value
                        font.features: {
                            "tnum": 1
                        }
                    }
                    M3Text {
                        anchors.verticalCenter: parent.verticalCenter
                        role: M3E.type.labelMedium
                        visible: seg.modelData.unit !== ""
                        text: seg.modelData.unit
                        color: M3E.color.onSurfaceVariant
                    }
                }
                HoverHandler {
                    id: segHover
                }
                // what the hover tells more, above the segment
                M3Tooltip {
                    shown: segHover.hovered
                    y: -height - 8
                    text: seg.modelData.tip
                }
            }
        }
    }
    // the mic's warning, between the numbers and the buttons: cut short rather than over the numbers
    M3Text {
        anchors.left: stats.right
        anchors.leftMargin: 12
        anchors.right: buttons.left
        anchors.rightMargin: 4
        anchors.verticalCenter: buttons.verticalCenter
        role: M3E.type.labelMedium
        visible: strip.client.warn !== "" && width > 24
        horizontalAlignment: Text.AlignRight
        elide: Text.ElideRight
        text: strip.client.warn === "clip" ? "clipping: turn the mic down" : "mic too quiet: turn it up"
        color: M3E.color.error
    }
    Row {
        id: buttons
        anchors.right: parent.right
        anchors.rightMargin: 4
        anchors.bottom: parent.bottom
        height: 34
        spacing: 4
        // his voice: on (Settings › Voice, Dictation or Always) or off; a click switches
        M3Button {
            id: voiceBtn
            anchors.verticalCenter: parent.verticalCenter
            variant: "standard"
            size: "xs"
            toggle: true
            selected: strip.client.voice !== "off"
            icon: selected ? "record_voice_over" : "voice_over_off"
            roles: strip.client.voiceReady ? M3E.color : Object.assign({}, M3E.color, {
                "primary": M3E.color.error
            })
            Accessible.name: "BMO's voice"
            onClicked: strip.voiceToggled()
            M3Tooltip {
                shown: voiceBtn.hovered
                anchors.right: parent.right
                y: -height - 8
                text: !strip.client.voiceReady ? "Voice not installed: run scripts/install-voice.sh" : ({
                        "off": "BMO's voice is off",
                        "dictation": "BMO speaks when you dictate",
                        "always": "BMO always speaks"
                    })[strip.client.voice] ?? ""
            }
        }
        // the mic: its name in the hover, so the numbers keep the room
        M3Button {
            id: micBtn
            anchors.verticalCenter: parent.verticalCenter
            variant: "standard"
            size: "xs"
            icon: strip.muted ? "mic_off" : "mic"
            roles: strip.muted ? Object.assign({}, M3E.color, {
                "onSurfaceVariant": M3E.color.error
            }) : M3E.color
            Accessible.name: "Microphone"
            onClicked: strip.micMenuToggled()
            M3Tooltip {
                shown: micBtn.hovered && !strip.micMenuOpen
                anchors.right: parent.right
                y: -height - 8
                text: AudioService.displayName(AudioService.source)
            }
        }
        M3Button {
            anchors.verticalCenter: parent.verticalCenter
            variant: "tonal"
            size: "xs"
            label: strip.client.lang.toUpperCase()
            Accessible.name: "Dictation language: " + label
            onClicked: strip.langRequested(({
                    "fr": "en",
                    "en": "auto",
                    "auto": "fr"
                })[strip.client.lang])
        }
    }
}
