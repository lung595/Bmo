pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.Services
import qs.DCommon.Widgets
import "../common"

// Wi-Fi and Bluetooth: each on or off, the network in use and its signal, the networks around (a click connects,
// the password is typed right in the card when one is needed), the paired Bluetooth devices (a click connects or
// disconnects, with their battery). Live from the DMS services; the user always wins on the two switches (Hold).
WidgetCard {
    id: root

    signal kept(string key, var value)

    readonly property bool hasWifi: (NetworkService.wifiDevices?.length ?? 0) > 0
    readonly property var networks: [...(NetworkService.wifiNetworks ?? [])].sort((a, b) => (b.ssid === NetworkService.currentWifiSSID) - (a.ssid === NetworkService.currentWifiSSID) || (b.signal ?? 0) - (a.signal ?? 0)).slice(0, 6)
    readonly property var devices: BluetoothService.pairedDevices ?? []
    // the secured network waiting for its password
    property string asking: ""

    function signalIcon(s) {
        return s >= 70 ? "wifi" : s >= 40 ? "wifi_2_bar" : "wifi_1_bar";
    }
    function join(n) {
        if (n.ssid === NetworkService.currentWifiSSID)
            return;
        if (n.secured && !n.saved) {
            asking = asking === n.ssid ? "" : n.ssid;
            return;
        }
        NetworkService.connectToWifi(n.ssid);
    }

    icon: "wifi"
    title: "Network"
    summary: (root.hasWifi ? (NetworkService.wifiEnabled ? (NetworkService.currentWifiSSID || "not connected") : "Wi-Fi off") : NetworkService.ethernetConnected ? "wired" : "offline") + " · BT " + (BluetoothService.enabled ? "on" : "off")

    // Wi-Fi and Bluetooth on or off: the card's line
    lineMin: netLine.implicitWidth
    line: Row {
        id: netLine
        height: parent?.height ?? 0
        anchors.right: parent?.right
        spacing: 10
        Row {
            anchors.verticalCenter: parent.verticalCenter
            visible: root.hasWifi
            spacing: 4
            DIcon {
                anchors.verticalCenter: parent.verticalCenter
                name: "wifi"
                size: 16
                color: Theme.surfaceVariantText
            }
            DToggle {
                anchors.verticalCenter: parent.verticalCenter
                checked: NetworkService.wifiEnabled
                toggling: NetworkService.wifiToggling
                onToggled: v => wifiHold.set(v)
            }
        }
        Row {
            anchors.verticalCenter: parent.verticalCenter
            visible: BluetoothService.available
            spacing: 4
            DIcon {
                anchors.verticalCenter: parent.verticalCenter
                name: "bluetooth"
                size: 16
                color: Theme.surfaceVariantText
            }
            DToggle {
                anchors.verticalCenter: parent.verticalCenter
                checked: BluetoothService.enabled
                onToggled: v => btHold.set(v)
            }
        }
    }

    Component.onCompleted: {
        NetworkService.addRef();
        NetworkService.scanWifi();
    }
    Component.onDestruction: NetworkService.removeRef()

    Hold {
        id: wifiHold
        key: "wifi"
        value: NetworkService.wifiEnabled
        onApply: v => {
            if (NetworkService.wifiEnabled !== v)
                NetworkService.toggleWifiRadio();
        }
        onKept: (k, v) => root.kept(k, v)
    }
    Hold {
        id: btHold
        key: "bluetooth"
        value: BluetoothService.enabled
        onApply: v => BluetoothService.setBluetoothEnabled(v)
        onKept: (k, v) => root.kept(k, v)
    }

    // a list row: icon, title and detail, something on the right
    component Line: Item {
        id: line
        property string icon
        property string text
        property string detail
        property bool active
        property bool clickable: true
        default property alias trailing: rightSlot.data
        signal clicked
        // a list item: the one in use in the secondary container, a state layer under the pointer
        readonly property color content: active ? M3E.color.onSecondaryContainer : M3E.color.onSurface
        width: parent?.width ?? 0
        height: 40
        Rectangle {
            anchors.fill: parent
            radius: M3E.shape.medium
            color: line.active ? M3E.color.secondaryContainer : "transparent"
            Rectangle {
                anchors.fill: parent
                radius: parent.radius
                color: line.content
                opacity: lineMouse.pressed ? M3E.state.pressed : lineMouse.containsMouse ? M3E.state.hover : 0
            }
        }
        DIcon {
            id: lineIcon
            x: 12
            anchors.verticalCenter: parent.verticalCenter
            name: line.icon
            size: 20
            color: line.active ? line.content : M3E.color.onSurfaceVariant
        }
        M3Text {
            id: lineText
            role: M3E.type.labelLarge
            emphasized: line.active
            x: 44
            anchors.verticalCenter: parent.verticalCenter
            width: Math.min(implicitWidth, parent.width - x - rightSlot.width - detailText.implicitWidth - 24)
            text: line.text
            elide: Text.ElideRight
            color: line.content
        }
        M3Text {
            id: detailText
            role: M3E.type.bodySmall
            anchors.left: lineText.right
            anchors.leftMargin: 8
            anchors.verticalCenter: parent.verticalCenter
            text: line.detail
            color: line.active ? line.content : M3E.color.onSurfaceVariant
        }
        MouseArea {
            id: lineMouse
            Accessible.role: Accessible.Button
            Accessible.name: line.text
            anchors.fill: parent
            enabled: line.clickable
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: line.clicked()
        }
        Row {
            id: rightSlot
            anchors.right: parent.right
            anchors.rightMargin: 12
            anchors.verticalCenter: parent.verticalCenter
            spacing: 6
        }
    }
    component Section: Item {
        id: section
        property string text
        default property alias trailing: sectionRight.data
        width: parent?.width ?? 0
        height: 30
        M3Text {
            role: M3E.type.labelMedium
            anchors.verticalCenter: parent.verticalCenter
            text: section.text
            color: Theme.surfaceVariantText
        }
        Row {
            id: sectionRight
            anchors.right: parent.right
            anchors.verticalCenter: parent.verticalCenter
        }
    }

    // Wi-Fi: the switch, then the networks around, the one in use first
    Section {
        text: !root.hasWifi ? "Wi-Fi · no Wi-Fi card" + (NetworkService.ethernetConnected ? ", wired: connected" : "") : "Wi-Fi"
        DToggle {
            visible: root.hasWifi
            checked: NetworkService.wifiEnabled
            toggling: NetworkService.wifiToggling
            onToggled: v => wifiHold.set(v)
        }
    }
    Column {
        width: parent.width
        spacing: 2
        visible: root.hasWifi && NetworkService.wifiEnabled
        Repeater {
            model: root.networks
            Column {
                id: net
                required property var modelData
                readonly property bool current: modelData.ssid === NetworkService.currentWifiSSID
                readonly property bool connecting: NetworkService.isConnecting && NetworkService.connectingSSID === modelData.ssid
                width: parent.width
                spacing: 4
                Line {
                    icon: root.signalIcon(net.modelData.signal ?? 0)
                    text: net.modelData.ssid || "Hidden network"
                    detail: net.connecting ? "connecting…" : net.current ? "connected · " + (net.modelData.signal ?? 0) + "%" : (net.modelData.signal ?? 0) + "%"
                    active: net.current
                    clickable: !net.current
                    onClicked: root.join(net.modelData)
                    DIcon {
                        visible: net.modelData.secured ?? false
                        name: "lock"
                        size: 14
                        color: Theme.surfaceVariantText
                    }
                }
                // the password, right here when the network needs one
                Row {
                    visible: root.asking === net.modelData.ssid
                    onVisibleChanged: if (visible)
                        pass.forceActiveFocus()
                    x: 44
                    width: parent.width - 44
                    spacing: 8
                    DTextField {
                        id: pass
                        width: parent.width - go.width - 8
                        placeholderText: "Password"
                        echoMode: TextInput.Password
                        showPasswordToggle: true
                        onAccepted: go.clicked()
                    }
                    DButton {
                        id: go
                        anchors.verticalCenter: parent.verticalCenter
                        text: "Connect"
                        enabled: pass.text.length > 0
                        onClicked: {
                            NetworkService.connectToWifi(net.modelData.ssid, pass.text);
                            pass.text = "";
                            root.asking = "";
                        }
                    }
                }
            }
        }
        M3Text {
            role: M3E.type.bodySmall
            visible: !!NetworkService.connectionError
            x: 8
            text: NetworkService.connectionError
            color: Theme.error
        }
    }

    // Bluetooth: the switch, then the paired devices (a click connects or disconnects)
    Section {
        text: BluetoothService.available ? "Bluetooth" : "Bluetooth · no adapter"
        DToggle {
            visible: BluetoothService.available
            checked: BluetoothService.enabled
            onToggled: v => btHold.set(v)
        }
    }
    Column {
        width: parent.width
        spacing: 2
        visible: BluetoothService.enabled
        Repeater {
            model: root.devices
            Line {
                id: device
                required property var modelData
                icon: BluetoothService.getDeviceIcon(modelData)
                text: modelData.name || modelData.deviceName || "Device"
                detail: BluetoothService.isDeviceBusy(modelData) ? "…" : modelData.connected ? "connected" : ""
                active: modelData.connected
                onClicked: modelData.connected ? modelData.disconnect() : BluetoothService.connectDeviceWithTrust(modelData)
                Row {
                    visible: device.modelData.batteryAvailable ?? false
                    spacing: 2
                    DIcon {
                        anchors.verticalCenter: parent.verticalCenter
                        name: "battery_full"
                        size: 14
                        color: Theme.surfaceVariantText
                    }
                    M3Text {
                        role: M3E.type.bodySmall
                        anchors.verticalCenter: parent.verticalCenter
                        text: Math.round((device.modelData.battery ?? 0) * 100) + "%"
                        color: Theme.surfaceVariantText
                    }
                }
            }
        }
    }
}
