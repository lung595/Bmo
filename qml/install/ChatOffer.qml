import QtQuick
import qs.DCommon.Widgets
import "../common"
import "install.mjs" as Install

// The chat's offer, at the moment a feature is missing (Space held with no dictation, a reply to say aloud with no
// voice, a PC tool bmo-pc did not find): what it needs, its size, its password, and Install…, Not now, Do not
// ask again. Once a feature per daemon run, never again after Do not ask again (the daemon keeps that). Install
// shows the exact command first when it needs root; then the card follows the install and says when it is ready.
Rectangle {
    id: card

    required property InstallLink link
    readonly property var offer: link.offer
    readonly property var words: offer ? Install.offerWords(offer) : null
    readonly property var plan: offer?.plan ?? null
    // asked: the command shown; started: following its rows until they are there
    property string stage: ""
    readonly property var mine: started ? (link.install?.rows ?? []).filter(r => (plan?.ids ?? []).includes(r.id)) : []
    readonly property bool started: stage === "started"
    readonly property bool done: started && mine.length > 0 && mine.every(r => r.status === "ok")
    readonly property bool stuck: started && mine.some(r => r.status === "failed")
    readonly property var run: link.install?.run ?? null
    signal settingsAsked

    function install() {
        if (plan.argv?.length && stage !== "asked") {
            stage = "asked";
            return;
        }
        link.start(plan.ids);
        stage = "started";
    }
    function answer(a) {
        stage = "";
        link.answerOffer(offer.feature, a);
    }
    function close() {
        stage = "";
        link.offer = null;
    }
    onOfferChanged: stage = ""

    visible: !!offer
    implicitHeight: col.implicitHeight + 32
    radius: M3E.shape.extraLarge
    color: M3E.color.surfaceContainerHigh

    Column {
        id: col
        x: 16
        y: 16
        width: parent.width - 32
        spacing: 10
        Row {
            width: parent.width
            spacing: 10
            DIcon {
                id: glyph
                name: card.done ? "check_circle" : card.words?.icon ?? "download"
                filled: card.done
                size: 24
                color: card.done ? M3E.color.tertiary : M3E.color.onSurfaceVariant
            }
            M3Text {
                width: parent.width - glyph.width - 10
                anchors.verticalCenter: glyph.verticalCenter
                text: card.done ? "Ready" : card.started ? "Installing " + (card.offer?.name ?? "").toLowerCase() : card.words?.title ?? ""
                role: M3E.type.titleMedium
                wrapMode: Text.Wrap
            }
        }
        M3Text {
            width: parent.width
            text: card.done ? card.words?.done ?? "" : card.stuck ? "One step did not work. Settings › System says why, and what fixes it." : card.started ? "You can chat meanwhile: BMO says when it is ready." : card.words?.body ?? ""
            // the command takes its room once Install… is pressed
            visible: card.stage !== "asked"
            color: M3E.color.onSurfaceVariant
            wrapMode: Text.Wrap
        }
        // in the way: offline, the battery, the room
        M3Text {
            visible: !card.started && !!card.plan && (card.plan.offline || card.plan.battery !== "ok" || card.plan.tight)
            width: parent.width
            text: card.plan?.offline ? "You are offline: it can install once you are back online." : card.plan?.tight ? "Not enough room on the disk for it." : card.plan?.battery === "low" ? "The battery is under 20 %: plug in first." : "You are on battery: BMO can wait for the charger."
            color: M3E.color.primary
            wrapMode: Text.Wrap
        }
        Column {
            visible: card.stage === "asked"
            width: parent.width
            spacing: 6
            M3Text {
                width: parent.width
                text: "The system asks your password, not BMO. He runs exactly this, once:"
                role: M3E.type.bodySmall
                color: M3E.color.onSurfaceVariant
                wrapMode: Text.Wrap
            }
            CodeBox {
                width: parent.width
                prompt: card.plan?.argv?.[0] ?? ""
                text: (card.plan?.argv ?? []).slice(1).join(" ")
            }
        }
        Column {
            visible: card.stage === "" && !!card.plan?.copy
            width: parent.width
            spacing: 6
            M3Text {
                width: parent.width
                text: "BMO runs nothing as root on this system. Install this your way, then come back:"
                role: M3E.type.bodySmall
                color: M3E.color.onSurfaceVariant
                wrapMode: Text.Wrap
            }
            CodeBox {
                width: parent.width
                text: card.plan?.copy ?? ""
            }
        }
        Column {
            visible: card.started && !card.done && !card.stuck
            width: parent.width
            spacing: 4
            M3Text {
                text: card.run ? card.run.title + (card.run.pct >= 0 ? " · " + card.run.pct + " %" : " · " + card.run.phase) : "Waiting its turn"
                role: M3E.type.labelMedium
                color: M3E.color.onSurfaceVariant
            }
            Wavy {
                width: parent.width
                pct: card.run?.pct ?? -1
            }
        }
        Row {
            anchors.right: parent.right
            spacing: 6
            M3Button {
                visible: !card.started && card.stage !== "asked"
                variant: "text"
                label: "Do not ask again"
                onClicked: card.answer("never")
            }
            M3Button {
                visible: !card.started
                variant: "text"
                label: "Not now"
                onClicked: card.answer("later")
            }
            M3Button {
                visible: !card.started && !!card.plan && card.plan.battery === "warn" && !card.plan.offline
                variant: "tonal"
                label: "When I plug in"
                onClicked: {
                    card.link.schedule(card.plan.ids);
                    card.answer("later");
                }
            }
            M3Button {
                visible: !card.started
                variant: "filled"
                label: card.stage === "asked" ? "Install · asks your password" : card.plan?.argv?.length ? "Install…" : "Install"
                enabled: !!card.plan && card.plan.ids.length > 0 && !card.plan.offline && card.plan.battery !== "low" && !card.plan.tight && !card.plan.copy
                onClicked: card.install()
            }
            M3Button {
                visible: card.stuck
                variant: "text"
                label: "Open Settings › System"
                onClicked: {
                    card.close();
                    card.settingsAsked();
                }
            }
            M3Button {
                visible: card.started
                variant: card.done ? "filled" : "text"
                label: card.done ? "OK" : "Hide"
                onClicked: card.close()
            }
        }
    }
}
