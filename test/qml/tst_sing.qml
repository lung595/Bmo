import QtQuick
import QtTest
import "../../qml/chat"

// He sings (the real Client on stubs of DMS and Quickshell): a sing event hands the song to the face and marks him
// singing till its end, Voice Off too; a hush, or his voice going quiet, ends it at once; typing in the field (a
// recalled message too) does not. Run by qmltestrunner
// (sing.test.ts).
Item {
    id: root

    Client {
        id: daemon
        voice: "off"
    }
    Composer {
        id: composer
        width: 600
        client: daemon
    }
    SignalSpy {
        id: sang
        target: daemon
        signalName: "sang"
    }

    TestCase {
        name: "Sing"

        function event(len) {
            return JSON.stringify({
                "type": "sing",
                "id": "we-wish-you",
                "title": "We Wish You a Merry Christmas",
                "at": Date.now(),
                "len": len,
                "bpm": 144,
                "lead": 0.5,
                "notes": [[500, 400]],
                "panels": []
            });
        }

        function test_singing() {
            daemon.handle(event(150));
            compare(sang.count, 1);
            compare(sang.signalArguments[0][0].id, "we-wish-you");
            verify(daemon.singing);
            // with Voice Off nothing says it ended: its length does
            tryCompare(daemon, "singing", false, 1000);

            daemon.handle(event(5000));
            verify(daemon.singing);
            daemon.hush();
            verify(!daemon.singing);

            daemon.handle(event(5000));
            daemon.handle(JSON.stringify({
                "type": "speaking",
                "on": false
            }));
            verify(!daemon.singing);
        }

        function test_typing_keeps_the_song() {
            daemon.handle(event(5000));
            composer.setText("what time is it");
            verify(daemon.singing);
            daemon.hush();
            verify(!daemon.singing);
        }
    }
}
