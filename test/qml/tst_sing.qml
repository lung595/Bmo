import QtQuick
import QtTest
import "../../qml/chat"

// He sings (the real Client on stubs of DMS and Quickshell): a sing event hands the song to the face and marks him
// singing till its end, Voice Off too; a hush, or his voice going quiet, ends it at once. Run by qmltestrunner
// (sing.test.ts).
Item {
    id: root

    Client {
        id: daemon
        voice: "off"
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
    }
}
