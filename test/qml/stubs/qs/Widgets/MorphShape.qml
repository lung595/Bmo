import QtQuick

// DMS's morphing shape for the QML tests: a rounded square that keeps the API (the real one needs DMS's style)
Rectangle {
    property string fromShape: "circle"
    property string toShape: "circle"
    property real progress: 0
    radius: width * 0.32
}
