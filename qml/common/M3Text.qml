import QtQuick

// Text in one of Material 3's type roles (M3E.type) and the shell's font: plain Text would take fontconfig's default
Text {
    property var role: M3E.type.bodyMedium
    // the role's emphasized weight (M3 Expressive), for what stands out: the current item, a title
    property bool emphasized: false

    color: M3E.color.onSurface
    font.family: M3E.font
    font.pixelSize: role.size
    font.weight: emphasized ? role.emphasized : role.weight
    font.letterSpacing: role.tracking
    lineHeight: role.line
    lineHeightMode: Text.FixedHeight
}
