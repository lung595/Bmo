pragma ComponentBehavior: Bound

import QtQuick
import qs.Common
import qs.DCommon.Widgets
import qs.Widgets

// Settings › Brain › Speed: what makes BMO quick and cheap (measured on the brain bench, 30 requests in French).
// Quick commands: a plain order is done without a model. The PC profile: his prompt knows this PC. The automatic
// model: a plain request goes to a small model, the rest to the one picked; the reply says which, and can ask the
// big one again.
Column {
    id: sp

    required property BrainLink link

    readonly property var speed: link.speed ?? {}
    readonly property string sep: "  ·  "
    readonly property var nameOf: p => link.providers.find(x => x.id === p)?.name ?? p
    // the small model: among the menu's models, the one set even when it is not pinned
    readonly property var smallRef: speed.routing?.small ?? null
    // with a local brain (Local AI, Ollama, LM Studio): none by default, the brain answers everything
    readonly property var localRef: speed.routing?.local ?? null
    readonly property var choices: {
        const list = link.models.map(m => ({
                    "provider": m.provider,
                    "id": m.id,
                    "name": m.name
                }));
        for (const ref of [smallRef, localRef])
            if (ref && !list.some(m => m.provider === ref.provider && m.id === ref.model))
                list.unshift({
                    "provider": ref.provider,
                    "id": ref.model,
                    "name": ref.model
                });
        return list;
    }

    spacing: Theme.spacingS

    StyledText {
        text: "Speed"
        font.pixelSize: Theme.fontSizeMedium
        font.weight: Theme.fontWeightMedium
        color: Theme.surfaceText
    }
    DToggle {
        width: parent.width
        text: "Quick commands"
        description: "A plain order (\"coupe le bluetooth\", \"mets le son à 30\", \"ouvre Firefox\") is done at once without a model, with the same approvals: about 0.1 s and no tokens instead of 2 to 3 s. Anything else goes to the model."
        checked: sp.speed.quick ?? true
        onToggled: on => sp.link.setSpeed({
                "quick": on
            })
    }
    DToggle {
        width: parent.width
        text: "Knows this PC"
        description: "A short profile of this PC (system, screens, sound outputs, paired devices, apps, DMS's commands; no serial, no secret) goes in his prompt, so he looks less. About 400 tokens, cached."
        checked: sp.speed.profile ?? true
        onToggled: on => sp.link.setSpeed({
                "profile": on
            })
    }
    DToggle {
        width: parent.width
        text: "Ready when open"
        description: "When the chat opens, his brain and his PC tools start before your first message: about 0.3 s sooner to his first word, 0.9 s sooner to the end of a reply. About 390 MB of memory while it is open, freed when it closes."
        checked: sp.speed.warm ?? true
        onToggled: on => sp.link.setSpeed({
                "warm": on
            })
    }
    DToggle {
        width: parent.width
        text: "Automatic model"
        description: "A plain request goes to the small model below, the rest (why, fixing, installing, writing, pictures) to the model picked. The reply says when the small one answered, and can ask the big one."
        checked: sp.speed.routing?.on ?? true
        onToggled: on => sp.link.setSpeed({
                "routing": {
                    "on": on
                }
            })
    }
    DDropdown {
        width: parent.width
        visible: sp.speed.routing?.on ?? true
        text: "Small model"
        description: "With a cloud brain: fast and cheap"
        currentValue: sp.smallRef ? sp.smallRef.provider + "\n" + sp.smallRef.model : ""
        options: sp.choices.map(m => sp.nameOf(m.provider) + sp.sep + m.name)
        optionValues: sp.choices.map(m => m.provider + "\n" + m.id)
        onValueChanged: value => {
            const [provider, model] = value.split("\n");
            if (provider && model)
                sp.link.setSpeed({
                    "routing": {
                        "small": {
                            "provider": provider,
                            "model": model
                        }
                    }
                });
        }
    }
    DDropdown {
        width: parent.width
        visible: sp.speed.routing?.on ?? true
        text: "Small model with a local brain"
        description: "Local AI, Ollama or LM Studio: none by default, so the brain answers everything and nothing leaves the PC. Qwen 3.5 4B (Local AI) if the graphics card has room for both"
        currentValue: sp.localRef ? sp.localRef.provider + "\n" + sp.localRef.model : ""
        options: ["None"].concat(sp.choices.map(m => sp.nameOf(m.provider) + sp.sep + m.name))
        optionValues: [""].concat(sp.choices.map(m => m.provider + "\n" + m.id))
        onValueChanged: value => {
            const [provider, model] = value.split("\n");
            sp.link.setSpeed({
                "routing": {
                    "local": provider && model ? {
                        "provider": provider,
                        "model": model
                    } : null
                }
            });
        }
    }
}
