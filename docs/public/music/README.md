# Battle music

The battle room has two built-in original chiptune loops synthesized in the browser. You can add your own tracks here without touching any code.

## Adding a track

1. Put an audio file in this folder (for example `my-battle-theme.mp3`). Browser-friendly formats such as MP3, OGG, WAV, M4A and FLAC work.
2. Add an entry to `tracks.json`:

```json
{
  "tracks": [
    {
      "id": "my-battle-theme",
      "title": "My Battle Theme",
      "artist": "Artist Name",
      "source": "Game or album",
      "file": "my-battle-theme.mp3",
      "volume": 1
    }
  ]
}
```

### Fields

| Field | Required | Notes |
| --- | --- | --- |
| `id` | yes | Letters, numbers, `-` and `_`, unique, not one of the built-in ids (`chip-showdown`, `chip-rival`). |
| `title` | yes | Shown in the track picker. |
| `artist` | no | Defaults to `Unknown artist`. |
| `source` | no | Game, album or composer credit shown next to the artist. |
| `file` | yes | Path relative to this folder (`my-track.mp3`, `subdir/track.ogg`), or an absolute `/...` / `https://...` URL. |
| `volume` | no | Per-track volume multiplier from `0` to `1`; defaults to `1`. |

Files are served at `/music/<file>` by Vite and by the deployed Worker. `npm run test:docs` validates the manifest and checks that every local file exists.

## Rules

- Only add music you composed or have permission to redistribute. Do not upload copyrighted game soundtracks.
- Tracks with errors are skipped and listed in the browser console. The built-in chiptune loops always remain available.
- Users can also pick a local audio file from their own computer in the battle music panel; that file is played with a temporary browser object URL and is never uploaded.
