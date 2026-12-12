pragma ComponentBehavior: Bound

import QtQuick
import qs.DCommon.Common
import qs.DCommon.Widgets
import "../widgets"

// The live cards of the exchange shown last, under the screen. Closed, a 44 px band; an open card is given its
// height (down to a screen that still shows a few lines), the screen's text scrolls meanwhile. One card: a line
// across; several: DMS's carousel (DCarousel), the card in focus wide, the others narrower; a click on a narrow
// card scrolls it into focus. An open card leaves the carousel: it grows from its slot to the strip's full width
// (container transform).
DFlickable {
    id: cards

    required property Client client
    // the strip's height once the open card has grown (the screen makes room for it)
    readonly property real need: cardsCol.need

    // a question from Bmo needs the screen: the open card folds
    function close() {
        cardsCol.close();
    }

    visible: client.liveWidgets.length > 0
    contentHeight: cardsCol.height
    clip: true

    Connections {
        target: cards.client
        function onSelectedChanged() {
            cardsCol.open = "";
        }
    }

    Item {
        id: cardsCol
        readonly property var names: ["network", "audio", "screen", "power"].filter(n => cards.client.liveWidgets.includes(n))
        // the card open across the strip, if any
        property string open: ""
        readonly property string across: names.includes(open) ? open : names.length === 1 ? names[0] : ""
        // the card open across the strip, as a card
        readonly property WidgetCard card: single.item as WidgetCard
        readonly property real need: card?.full ? card.fullHeight : 44
        // where the open card comes from in the carousel, 0 to 1 while it grows to the full width
        property real fromX: 0
        property real fromWidth: width
        property real grown: 1
        function compFor(name) {
            return ({
                    "network": netComp,
                    "audio": audioComp,
                    "screen": screenComp,
                    "power": powerComp
                })[name] ?? null;
        }
        function openFrom(name, slot) {
            const p = slot.mapToItem(cardsCol, 0, 0);
            fromX = p.x;
            fromWidth = slot.width;
            open = name;
            grown = 0;
            grow.to = 1;
            grow.restart();
            card.full = true;
        }
        function close() {
            if (card)
                card.full = false;
        }
        width: cards.width
        height: card ? card.height : names.length > 1 ? carousel.height : 0

        DAnim {
            id: grow
            target: cardsCol
            property: "grown"
            duration: Style.expressiveDurations.expressiveDefaultSpatial
            easing.bezierCurve: Style.expressiveCurves.expressiveDefaultSpatial
            // folded back into its slot: the carousel takes over
            onFinished: if (to === 0)
                cardsCol.open = ""
        }
        Loader {
            id: single
            x: cardsCol.fromX * (1 - cardsCol.grown)
            width: cardsCol.fromWidth + (cardsCol.width - cardsCol.fromWidth) * cardsCol.grown
            active: cardsCol.across !== ""
            sourceComponent: active ? cardsCol.compFor(cardsCol.across) : null
        }
        Connections {
            target: cardsCol.card
            function onFullChanged() {
                // closed while several cards show: it folds back into its slot first
                if (!cardsCol.card.full && cardsCol.names.length > 1) {
                    grow.to = 0;
                    grow.restart();
                } else {
                    cardsCol.open = cardsCol.card.full ? cardsCol.across : "";
                }
            }
        }
        // M3's hero layout on DMS's carousel: the card in focus large, the others pills (two cards: the other one
        // keeps its title). The stock multi-browse keylines never let a middle card of 3 or 4 grow, so a click
        // could not bring it into focus. One wheel notch (DCarousel steps by itemWidth + spacing) moves one card.
        DCarousel {
            id: carousel
            readonly property real stride: itemWidth + spacing
            // the card in focus, fractional while it moves
            readonly property real at: (contentX - originX) / stride
            readonly property real medium: count === 2 ? 140 : smallItemWidth
            readonly property real large: width - (count - 1) * spacing - medium - (count - 2) * smallItemWidth
            function sizeAt(i) {
                const d = Math.abs(i - at);
                return d < 1 ? large + (medium - large) * d : medium + (smallItemWidth - medium) * Math.min(1, d - 1);
            }
            function xAt(i) {
                let x = 0;
                for (let k = 0; k < i; k++)
                    x += sizeAt(k) + spacing;
                return x;
            }
            function focusOn(i) {
                scrollTo.to = originX + Math.max(0, Math.min(count - 1, i)) * stride;
                scrollTo.restart();
            }
            width: parent.width
            height: 44
            visible: cardsCol.names.length > 1 && !cardsCol.card
            // kept while a card is open, so the carousel comes back where it was
            model: cardsCol.names.length > 1 ? cardsCol.names : []
            // the pill is a 44 px touch target
            smallItemWidth: 44
            spacing: 8
            // every card stays loaded, its pill drawn wherever the focus is
            displayMarginBeginning: count * stride
            displayMarginEnd: count * stride
            // room to scroll the last card into focus
            footer: Item {
                width: carousel.width - carousel.itemWidth
            }
            // a touchpad stops between two cards: settle on the nearest
            onContentXChanged: if (!scrollTo.running && !moving)
                settle.restart()
            onMovementEnded: settle.restart()
            Timer {
                id: settle
                interval: 150
                onTriggered: if (Math.abs(carousel.at - Math.round(carousel.at)) > 0.01)
                    carousel.focusOn(Math.round(carousel.at))
            }
            DAnim {
                id: scrollTo
                target: carousel
                property: "contentX"
                duration: Style.expressiveDurations.expressiveDefaultSpatial
                easing.bezierCurve: Style.expressiveCurves.expressiveDefaultSpatial
            }
            delegate: Item {
                id: cardSlot
                required property string modelData
                required property int index
                width: carousel.itemWidth
                height: carousel.height
                Loader {
                    id: slotCard
                    x: carousel.xAt(cardSlot.index) - (cardSlot.x - carousel.contentX)
                    width: carousel.sizeAt(cardSlot.index)
                    sourceComponent: cardsCol.compFor(cardSlot.modelData)
                    onLoaded: (item as WidgetCard).inRow = true
                }
                Binding {
                    target: slotCard.item
                    property: "pill"
                    value: slotCard.width < 90
                    when: slotCard.item !== null
                }
                Binding {
                    target: slotCard.item
                    property: "focused"
                    value: Math.round(carousel.at) === cardSlot.index
                    when: slotCard.item !== null
                }
                Connections {
                    target: slotCard.item
                    function onPicked() {
                        carousel.focusOn(cardSlot.index);
                    }
                    function onOpenRequested() {
                        cardsCol.openFrom(cardSlot.modelData, slotCard);
                    }
                }
            }
        }
    }
    Component {
        id: netComp
        NetworkWidget {
            width: parent?.width ?? 0
            onKept: (k, v) => cards.client.overrode(k, v)
        }
    }
    Component {
        id: audioComp
        AudioWidget {
            width: parent?.width ?? 0
            onKept: (k, v) => cards.client.overrode(k, v)
        }
    }
    Component {
        id: screenComp
        ScreenWidget {
            width: parent?.width ?? 0
            onKept: (k, v) => cards.client.overrode(k, v)
        }
    }
    Component {
        id: powerComp
        PowerWidget {
            width: parent?.width ?? 0
            onKept: (k, v) => cards.client.overrode(k, v)
        }
    }
}
