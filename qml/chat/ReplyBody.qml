pragma ComponentBehavior: Bound

import QtQuick
import "exchanges.mjs" as Exchanges

// The reply on BMO's screen, cut into its text (commands copy themselves on a click; the mouse selects, ChatText) and
// the data it shows as tables, bar charts and gauges (DataBlock). While it streams, a cursor follows the last words.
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
            ChatText {
                id: replyText
                objectName: "replyText"
                width: parent.width
                visible: part.modelData.kind === "text"
                readonly property var r: Exchanges.richText(part.modelData.text ?? "")
                textFormat: TextEdit.RichText
                text: visible ? "<style>a { color: #ffcf7a; text-decoration: none; font-family: monospace; font-size: 15px; }</style>" + r.html + (body.streaming && part.index === body.parts.length - 1 ? " █" : "") : ""
                codes: r.codes
                whole: body.reply
                // a click on a code copies it; a drag or a double click over it selects
                TapHandler {
                    onSingleTapped: point => {
                        if (replyText.linkAt(point.position.x, point.position.y) && !replyText.selectedText)
                            body.copyRequested(replyText.wholeAt(point.position.x, point.position.y));
                    }
                }
                HoverHandler {
                    cursorShape: replyText.hoveredLink ? Qt.PointingHandCursor : Qt.IBeamCursor
                }
                color: "#b9f5cf"
                font.family: body.fontFamily
                font.pixelSize: 23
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
