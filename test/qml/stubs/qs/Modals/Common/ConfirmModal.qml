import QtQuick

// DMS's confirmation dialog for the QML tests: what it was asked to show
Item {
    property var options: null
    function showWithOptions(o) {
        options = o;
    }
}
