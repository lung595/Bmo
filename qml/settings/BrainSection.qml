import QtQuick

// Settings › Brain: the provider, its key or server, its models, the failover and the speed, still the earlier
// component (BrainSettings) until part 2 restyles it. The choice is saved in the store too, so the chat follows.
Column {
    id: section

    required property Store store
    required property BrainLink link

    width: parent?.width ?? 0

    BrainSettings {
        daemon: section.link
        save: (key, value) => section.store.save(key, value)
    }
}
