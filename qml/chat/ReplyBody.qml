pragma ComponentBehavior: Bound

import QtQuick
import "exchanges.mjs" as Exchanges

// The reply on BMO's screen, cut into its text (commands copy themselves on a click) and the data it shows as
// tables, bar charts and gauges (DataBlock). While it streams, a cursor follows the last words.
Column {
    id: body

    property string reply: ""
    property bool streaming: false
    property string fontFamily: ""
    readonly property var parts: Exchanges.blocks(reply, streaming)
    // a command or a code block clicked: what it copies
    signal copyRequested(string code)

    spacing: 4

    Repeater {
        // by count: a delta changes the parts in place, the delegates stay (an array model rebuilds them all)
        model: body.parts.length
        Column {
            id: part
            required property int index
            readonly property var modelData: body.parts[index] ?? ({})
            width: body.width
            Text {
                id: replyText
                width: parent.width
                visible: part.modelData.kind === "text"
                readonly property var r: Exchanges.richText(part.modelData.text ?? "")
                textFormat: Text.RichText
                text: visible ? "<style>a { color: #ffcf7a; text-decoration: none; font-family: monospace; font-size: 15px; }</style>" + r.html + (body.streaming && part.index === body.parts.length - 1 ? " █" : "") : ""
                onLinkActivated: link => body.copyRequested(r.codes[Number(link.slice(5))] ?? "")
                HoverHandler {
                    cursorShape: replyText.hoveredLink ? Qt.PointingHandCursor : Qt.ArrowCursor
                }
                color: "#b9f5cf"
                font.family: body.fontFamily
                // VT323's "fi" ligature turns "firefox" into "ﬁrefox"
                font.features: {
                    "liga": 0
                }
                font.pixelSize: 23
                wrapMode: Text.Wrap
                lineHeight: 0.95
            }
            DataBlock {
                width: parent.width
                visible: part.modelData.kind !== "text"
                block: part.modelData
                fontFamily: body.fontFamily
                topPadding: 4
                bottomPadding: 6
            }
        }
    }
}
