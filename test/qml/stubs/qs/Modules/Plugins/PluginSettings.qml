import QtQuick

// DMS's plugin settings page for the QML tests: its children in a column, as DMS lays them out, and the scroll to a
// row it offers (none here)
Item {
    id: root

    required property string pluginId
    property var pluginService: null
    default property list<QtObject> content

    function ensureItemVisible(item) {
    }

    implicitHeight: column.implicitHeight
    height: implicitHeight
    onContentChanged: {
        for (const item of content)
            if (item instanceof Item)
                item.parent = column;
    }
    Column {
        id: column
        width: parent.width
        spacing: 12
    }
}
