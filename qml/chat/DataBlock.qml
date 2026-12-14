pragma ComponentBehavior: Bound

import QtQuick

// A table, a bar chart or gauges in a reply, drawn in BMO's green screen: his pixel font, green bars made of
// blocks, the biggest bar and a gauge above 90 % in amber (exchanges.mjs blocks() reads them out of the reply's text).
// A table's cells select with the mouse (ChatText); Copy with nothing selected takes the table, tab separated.
Column {
    id: chart

    required property var block
    property string fontFamily: ""

    readonly property color ink: "#b9f5cf"
    readonly property color dim: "#7fbf9a"
    readonly property color amber: "#ffcf7a"
    readonly property color track: "#1f3d30"
    readonly property color rule: "#2f5a46"
    readonly property var items: block.items ?? []
    readonly property real biggest: Math.max(...items.map(i => i.value ?? 0), 0)
    // the font is monospaced: a column's width is its longest text's length times one character
    readonly property real cw: charMetrics.advanceWidth
    readonly property real labelW: Math.min(width * 0.35, Math.max(0, ...items.map(i => i.label.length)) * cw)
    readonly property real valueW: Math.max(0, ...items.map(i => i.text.length)) * cw

    spacing: 6

    TextMetrics {
        id: charMetrics
        font.family: chart.fontFamily
        font.pixelSize: 19
        text: "0"
    }

    Text {
        width: parent.width
        visible: !!chart.block.title
        text: (chart.block.title ?? "").toUpperCase()
        textFormat: Text.PlainText
        color: chart.amber
        font.family: chart.fontFamily
        // VT323's "fi" ligature turns "firefox" into "ﬁrefox"
        font.features: {
            "liga": 0
        }
        font.pixelSize: 18
        elide: Text.ElideRight
    }

    // bars: label, a bar of blocks scaled to the biggest value, the value as written
    Repeater {
        model: chart.block.kind === "bars" ? chart.items : []
        Item {
            id: bar
            required property var modelData
            readonly property bool best: chart.biggest > 0 && modelData.value === chart.biggest
            width: chart.width
            height: 20
            Text {
                width: chart.labelW
                height: parent.height
                verticalAlignment: Text.AlignVCenter
                text: bar.modelData.label
                textFormat: Text.PlainText
                color: chart.ink
                font.family: chart.fontFamily
                font.features: {
                    "liga": 0
                }
                font.pixelSize: 19
                elide: Text.ElideRight
            }
            Rectangle {
                id: lane
                x: chart.labelW + 10
                y: (parent.height - height) / 2
                width: Math.max(0, chart.width - x - chart.valueW - 10)
                height: 12
                color: chart.track
                // the bar in blocks of 6 px, like the console's screen
                Row {
                    spacing: 2
                    Repeater {
                        // a zero shows an empty lane, any other value at least one block
                        model: bar.modelData.value > 0 ? Math.max(1, Math.round(bar.modelData.value / chart.biggest * Math.floor(lane.width / 8))) : 0
                        Rectangle {
                            width: 6
                            height: lane.height
                            color: bar.best ? chart.amber : chart.ink
                        }
                    }
                }
            }
            Text {
                x: chart.width - width
                width: chart.valueW
                height: parent.height
                horizontalAlignment: Text.AlignRight
                verticalAlignment: Text.AlignVCenter
                text: bar.modelData.text
                textFormat: Text.PlainText
                color: bar.best ? chart.amber : chart.dim
                font.family: chart.fontFamily
                font.features: {
                    "liga": 0
                }
                font.pixelSize: 19
            }
        }
    }

    // gauges: label and value over a track filled to its share, with the percent
    Repeater {
        model: chart.block.kind === "gauge" ? chart.items : []
        Column {
            id: gauge
            required property var modelData
            // above 90 % it shows in amber
            readonly property bool full: modelData.share > 0.9
            width: chart.width
            spacing: 2
            bottomPadding: 4
            Item {
                width: parent.width
                height: 22
                Text {
                    width: parent.width - gaugeValue.implicitWidth - 10
                    text: gauge.modelData.label
                    textFormat: Text.PlainText
                    color: chart.ink
                    font.family: chart.fontFamily
                    font.features: {
                        "liga": 0
                    }
                    font.pixelSize: 19
                    elide: Text.ElideRight
                }
                Text {
                    id: gaugeValue
                    anchors.right: parent.right
                    text: gauge.modelData.text + (gauge.modelData.text.includes("%") ? "" : "  " + Math.round(gauge.modelData.share * 100) + "%")
                    textFormat: Text.PlainText
                    color: gauge.full ? chart.amber : chart.dim
                    font.family: chart.fontFamily
                    font.features: {
                        "liga": 0
                    }
                    font.pixelSize: 19
                }
            }
            Rectangle {
                id: gaugeTrack
                width: parent.width
                height: 12
                color: chart.track
                Row {
                    spacing: 2
                    Repeater {
                        model: Math.round(gauge.modelData.share * Math.floor(gaugeTrack.width / 8))
                        Rectangle {
                            width: 6
                            height: gaugeTrack.height
                            color: gauge.full ? chart.amber : chart.ink
                        }
                    }
                }
            }
        }
    }

    // a table: amber header, a rule, rows on a faint stripe; long cells wrap
    Column {
        id: table
        visible: chart.block.kind === "table"
        width: chart.width
        readonly property var head: chart.block.head ?? []
        readonly property var rows: chart.block.rows ?? []
        readonly property var align: chart.block.align ?? []
        readonly property string tsv: [head].concat(rows).map(r => r.join("\t")).join("\n")
        // each column as wide as its longest text, the longest ones cut down first until the row fits; what is
        // left over is shared out
        readonly property var widths: {
            const n = head.length;
            if (!n || !(chart.cw > 0))
                return head.map(() => width / Math.max(1, n));
            const lens = head.map((h, c) => Math.max(String(h).length, ...rows.map(r => String(r[c] ?? "").length), 2));
            const room = Math.floor((width - n * 12) / chart.cw);
            let cap = Math.max(...lens);
            while (cap > 3 && lens.reduce((a, l) => a + Math.min(l, cap), 0) > room)
                cap--;
            const fit = lens.map(l => Math.min(l, cap));
            const sum = fit.reduce((a, b) => a + b, 0);
            const extra = Math.max(0, width - sum * chart.cw - n * 12);
            return fit.map(l => l * chart.cw + 12 + extra * l / sum);
        }
        Repeater {
            // a count: a streamed token updates the last row's cells, no rebuild of every row
            model: table.visible ? table.rows.length + 1 : 0
            Rectangle {
                id: tableRow
                required property int index
                readonly property var modelData: index === 0 ? table.head : table.rows[index - 1] ?? []
                width: table.width
                height: cellRow.height + 6
                color: index > 0 && index % 2 === 0 ? Qt.alpha("#ffffff", 0.04) : "transparent"
                Row {
                    id: cellRow
                    y: 3
                    Repeater {
                        model: table.head.length
                        ChatText {
                            required property int index
                            objectName: "cell"
                            whole: table.tsv
                            width: table.widths[index] ?? 0
                            leftPadding: 6
                            rightPadding: 6
                            text: tableRow.index === 0 ? String(tableRow.modelData[index] ?? "").toUpperCase() : String(tableRow.modelData[index] ?? "")
                            textFormat: TextEdit.PlainText
                            horizontalAlignment: table.align[index] === "right" ? TextEdit.AlignRight : table.align[index] === "center" ? TextEdit.AlignHCenter : TextEdit.AlignLeft
                            color: tableRow.index === 0 ? chart.amber : chart.ink
                            font.family: chart.fontFamily
                            font.pixelSize: tableRow.index === 0 ? 17 : 19
                        }
                    }
                }
                Rectangle {
                    visible: tableRow.index === 0
                    anchors.bottom: parent.bottom
                    width: parent.width
                    height: 1
                    color: chart.rule
                }
            }
        }
    }
}
