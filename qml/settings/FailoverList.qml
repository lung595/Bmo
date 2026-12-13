pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.DCommon.Widgets
import qs.Widgets
import "../common"

// Settings › Failover: off by default. On, a reply that fails before any word goes to the next brain of this
// ordered list, and the reply says which one answered. Brains are picked among the menu's models.
Column {
    id: fo

    required property BrainLink link

    readonly property var chain: link.failover?.chain ?? []
    readonly property string sep: "  ·  "
    readonly property var nameOf: p => link.providers.find(x => x.id === p)?.name ?? p
    // what can be added: the menu's models not in use and not in the chain yet
    readonly property var candidates: link.models.filter(m => !(m.provider === link.provider && m.id === link.model) && !chain.some(r => r.provider === m.provider && r.model === m.id))

    function setChain(list) {
        link.setFailover({
            "chain": list
        });
    }
    function shift(i, by) {
        const list = chain.slice();
        const j = i + by;
        if (j < 0 || j >= list.length)
            return;
        [list[i], list[j]] = [list[j], list[i]];
        setChain(list);
    }

    spacing: Theme.spacingS

    DToggle {
        width: parent.width
        text: "Failover"
        description: "When the brain in use fails (no network, a refused key, a server down), the next one below answers instead, and the reply says which. Off: BMO just says what went wrong."
        checked: fo.link.failover?.on ?? false
        onToggled: on => fo.link.setFailover({
                "on": on
            })
    }
    Repeater {
        model: fo.link.failover?.on ? fo.chain : []
        Rectangle {
            id: entry
            required property var modelData
            required property int index
            width: fo.width
            height: 48
            radius: M3E.shape.large
            color: Theme.surfaceContainerHigh
            StyledText {
                x: Theme.spacingL
                anchors.verticalCenter: parent.verticalCenter
                width: parent.width - x - entryActions.width - Theme.spacingS
                text: (entry.index + 1) + ".  " + fo.nameOf(entry.modelData.provider) + fo.sep + entry.modelData.model
                elide: Text.ElideRight
                color: Theme.surfaceText
                font.pixelSize: Theme.fontSizeMedium
            }
            Row {
                id: entryActions
                anchors.right: parent.right
                anchors.rightMargin: Theme.spacingXS
                anchors.verticalCenter: parent.verticalCenter
                DIconButton {
                    iconName: "arrow_upward"
                    enabled: entry.index > 0
                    tooltipText: "Earlier"
                    onClicked: fo.shift(entry.index, -1)
                }
                DIconButton {
                    iconName: "arrow_downward"
                    enabled: entry.index < fo.chain.length - 1
                    tooltipText: "Later"
                    onClicked: fo.shift(entry.index, 1)
                }
                DIconButton {
                    iconName: "close"
                    tooltipText: "Remove"
                    onClicked: fo.setChain(fo.chain.filter((_, i) => i !== entry.index))
                }
            }
        }
    }
    DDropdown {
        width: parent.width
        visible: (fo.link.failover?.on ?? false) && fo.candidates.length > 0
        text: "Add a brain"
        description: "Among the models pinned to the chat's menu"
        currentValue: ""
        options: fo.candidates.map(m => fo.nameOf(m.provider) + fo.sep + m.name)
        optionValues: fo.candidates.map(m => m.provider + "\n" + m.id)
        onValueChanged: value => {
            const [provider, model] = value.split("\n");
            if (provider && model)
                fo.setChain(fo.chain.concat([
                    {
                        "provider": provider,
                        "model": model
                    }
                ]));
        }
    }
}
