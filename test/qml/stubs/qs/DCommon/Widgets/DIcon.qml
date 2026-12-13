import QtQuick

// DMS's icon for the QML tests: the Material Symbols font DMS installs, when it is there
Item {
    property alias name: glyph.text
    property alias size: glyph.font.pixelSize
    property alias color: glyph.color
    property bool filled: false

    implicitWidth: glyph.font.pixelSize
    implicitHeight: glyph.font.pixelSize
    Text {
        id: glyph
        anchors.fill: parent
        font.family: "DCommon Material Symbols Rounded"
        horizontalAlignment: Text.AlignHCenter
        verticalAlignment: Text.AlignVCenter
    }
}
