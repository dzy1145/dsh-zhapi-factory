"""Only used when the creator explicitly selects an online voice for a station."""
import asyncio
import json
import sys
from pathlib import Path


async def main():
    library, directory, voice = sys.argv[1:]
    sys.path.insert(0, library)
    import edge_tts
    folder = Path(directory)
    data = (folder / "text.txt").read_text(encoding="utf-8")
    words = []
    with (folder / "raw.mp3").open("xb") as f:
        async for token in edge_tts.Communicate(data, voice, rate="+10%", boundary="WordBoundary").stream():
            if token["type"] == "audio":
                f.write(token["data"])
            elif token["type"] == "WordBoundary":
                words.append([token["text"], token["offset"]/10000000])
    (folder / "words.json").write_text(json.dumps(words, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    asyncio.run(main())
