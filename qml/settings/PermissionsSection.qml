import QtQuick

// Settings › Permissions: the trust level, the access categories and the always-allowed commands, still the
// earlier component (ApprovalSettings) until part 2 restyles it.
Column {
    id: section

    required property Store store
    required property BrainLink link

    width: parent?.width ?? 0

    ApprovalSettings {
        width: parent.width
        link: section.link
    }
}
