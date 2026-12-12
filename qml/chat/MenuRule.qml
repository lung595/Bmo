import QtQuick
import qs.Common

// A hairline between a menu's parts
Rectangle {
    width: parent?.width ?? 0
    height: 1
    color: Qt.alpha(Theme.outline, 0.15)
}
