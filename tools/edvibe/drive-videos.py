# Downloads Google Drive videos (they must be shared "anyone with the link") and makes phone-friendly MP4 copies.
# Usage (from tools/edvibe): python -X utf8 drive-videos.py <drive file id> [<id> ...]
# Writes data/<id>.bin (original) and data/<id>.mp4 (H.264 + AAC, at most 1280 px wide, fast start). Needs ffmpeg.
# Then, in the teacher's page (load-site.js pasted, bridge running), upload each <id>.mp4 with Cloud.upload('lesson-media', ...)
# and put the returned URL into data.url of the video exercise (see HANDOVER.md, part 7).
import sys, subprocess, urllib.request, concurrent.futures as cf


def fetch(i):
    u = f'https://drive.usercontent.google.com/download?id={i}&export=download&confirm=t'
    try:
        r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=600)
        b = r.read()
        if b[4:8] != b'ftyp':
            return i, 'NOT A VIDEO (is the file shared?)', len(b)
        open(f'data/{i}.bin', 'wb').write(b)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'data/{i}.bin', '-vf', "scale='min(1280,iw)':-2",
                        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p',
                        '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', f'data/{i}.mp4'], check=True)
        return i, 'ok', len(b)
    except Exception as e:
        return i, 'ERR ' + str(e)[:100], 0


with cf.ThreadPoolExecutor(4) as ex:
    for row in ex.map(fetch, sys.argv[1:]):
        print(*row)
