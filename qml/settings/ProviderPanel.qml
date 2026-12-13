pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.DCommon.Widgets
import qs.Widgets

// One provider's setup: its key (typed once, sent to the daemon's keyring, then only its mask shows), its
// server's URL for the local ones, and a test that says in words whether it answers.
Column {
    id: panel

    required property BrainLink link
    // the provider shown (a ProviderInfo)
    required property var info

    readonly property string pid: info?.id ?? ""
    readonly property var result: link.tests[pid] ?? null
    readonly property bool testing: !!link.waiting[pid]
    // a key field open: none saved yet, or Replace was clicked
    property bool replacing: false
    onPidChanged: {
        replacing = false;
        keyField.text = "";
    }

    spacing: Theme.spacingM

    StyledText {
        width: parent.width
        wrapMode: Text.WordWrap
        color: Theme.surfaceVariantText
        font.pixelSize: Theme.fontSizeSmall
        text: panel.info?.managed ? "BMO's own local AI: llama.cpp, run by BMO on this PC. Free, private, and it works offline. Install it and pick its models in Settings › Local AI." : panel.info?.kind === "cli" ? "Your Claude subscription, through the claude command (sign in with `claude` in a terminal once). No key here." : panel.info?.kind === "local" ? "A model server on this PC that speaks the OpenAI API: Ollama, LM Studio, llama.cpp's llama-server, vLLM… Free, and nothing leaves the PC. A key only if your server asks for one." : "Paid per use with an API key from " + panel.info?.name + ". The key goes to the system keyring, never in the settings file."
    }

    // the key: its mask with Replace and Clear, or a field
    Row {
        width: parent.width
        spacing: Theme.spacingS
        visible: panel.info?.kind !== "cli" && !panel.info?.managed && !!panel.info?.key && !panel.replacing
        DIcon {
            anchors.verticalCenter: parent.verticalCenter
            name: "key"
            size: 20
            color: Theme.primary
        }
        StyledText {
            anchors.verticalCenter: parent.verticalCenter
            width: parent.width - 20 - replaceButton.width - clearButton.width - 3 * parent.spacing
            text: "Key " + (panel.info?.key ?? "")
            color: Theme.surfaceText
            font.pixelSize: Theme.fontSizeMedium
            elide: Text.ElideRight
        }
        DButton {
            id: replaceButton
            anchors.verticalCenter: parent.verticalCenter
            variant: "text"
            text: "Replace"
            onClicked: {
                panel.replacing = true;
                keyField.forceActiveFocus();
            }
        }
        DButton {
            id: clearButton
            anchors.verticalCenter: parent.verticalCenter
            variant: "tonal"
            danger: true
            iconName: "delete"
            text: "Clear"
            onClicked: panel.link.clearKey(panel.pid)
        }
    }
    Row {
        width: parent.width
        spacing: Theme.spacingS
        visible: panel.info?.kind !== "cli" && !panel.info?.managed && (!panel.info?.key || panel.replacing)
        DTextField {
            id: keyField
            width: parent.width - saveKey.width - parent.spacing
            outlined: true
            leftIconName: "key"
            labelText: panel.info?.needsKey ? "API key" : "API key (optional)"
            placeholderText: "Paste the key"
            echoMode: passwordVisible ? TextInput.Normal : TextInput.Password
            showPasswordToggle: true
            onAccepted: saveKey.save()
        }
        DButton {
            id: saveKey
            anchors.verticalCenter: keyField.verticalCenter
            text: "Save"
            iconName: "check"
            enabled: keyField.text.trim().length > 0
            busy: panel.testing && keyField.text.length > 0
            function save() {
                if (!enabled)
                    return;
                if (!panel.link.setKey(panel.pid, keyField.text))
                    return;
                // gone from the page at once: the daemon has it
                keyField.text = "";
                panel.replacing = false;
            }
            onClicked: save()
        }
    }

    // the server's address, for the local ones
    Row {
        width: parent.width
        spacing: Theme.spacingS
        visible: panel.info?.kind === "local" && !panel.info?.managed
        DTextField {
            id: urlField
            width: parent.width - (resetUrl.visible ? resetUrl.width + parent.spacing : 0)
            outlined: true
            leftIconName: "link"
            labelText: "Server URL"
            placeholderText: panel.info?.defaultUrl || "http://localhost:8080/v1"
            text: panel.info?.url ?? ""
            onEditingFinished: if (text.trim() !== (panel.info?.url ?? ""))
                panel.link.setUrl(panel.pid, text)
        }
        DButton {
            id: resetUrl
            anchors.verticalCenter: urlField.verticalCenter
            visible: !!panel.info?.defaultUrl && panel.info?.url !== panel.info?.defaultUrl
            variant: "text"
            text: "Default"
            onClicked: panel.link.setUrl(panel.pid, "")
        }
    }

    // does it answer
    Row {
        width: parent.width
        spacing: Theme.spacingM
        DButton {
            id: testButton
            anchors.verticalCenter: parent.verticalCenter
            variant: "tonal"
            iconName: "network_check"
            text: "Test"
            busy: panel.testing
            enabled: !panel.testing
            onClicked: panel.link.test(panel.pid)
        }
        DIcon {
            anchors.verticalCenter: parent.verticalCenter
            visible: !!panel.result
            name: panel.result?.ok ? "check_circle" : "error"
            size: 20
            color: panel.result?.ok ? Theme.primary : Theme.error
        }
        StyledText {
            anchors.verticalCenter: parent.verticalCenter
            width: parent.width - testButton.width - 20 - 2 * parent.spacing
            visible: !!panel.result
            text: panel.result?.message ?? ""
            wrapMode: Text.WordWrap
            color: panel.result?.ok ? Theme.surfaceText : Theme.error
            font.pixelSize: Theme.fontSizeSmall
        }
    }
}
