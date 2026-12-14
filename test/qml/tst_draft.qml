pragma ComponentBehavior: Bound

import QtQuick
import QtTest
import Quickshell.Io
import "../../qml/chat"

// The composer keeps its draft (qml/chat/Composer.qml): the text and pictures not sent yet are written a moment
// after the last change and come back in a new composer, as when the chat opens again; a message sent empties it.
// Run by qmltestrunner (draft.test.ts).
Item {
    id: root

    width: 720
    height: 528

    Client {
        id: daemon
        chatLang: "fr"
        lang: "auto"
        voice: "dictation"
    }
    // the composer's file, as the stubs keep it
    FileView {
        id: draftFile
        path: "/.local/share/heybmo/draft.json"
    }
    Component {
        id: maker
        Composer {
            width: 600
            client: daemon
        }
    }

    TestCase {
        name: "Draft"
        when: windowShown

        function test_draft_comes_back() {
            const first = createTemporaryObject(maker, root);
            first.setText("Rappelle-moi les courses");
            first.attach(["/tmp/liste.png"]);
            wait(600);
            const second = createTemporaryObject(maker, root);
            compare(second.text, "Rappelle-moi les courses");
            compare(second.images, ["/tmp/liste.png"]);
        }
        function test_broken_file_is_ignored() {
            draftFile.setText("{not json");
            const c = createTemporaryObject(maker, root);
            compare(c.text, "");
            compare(c.images.length, 0);
        }
    }
}
