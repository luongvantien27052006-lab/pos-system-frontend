/**
 * Giọng nói "Bạn có đơn app mới" khi có đơn từ App.
 * File ghi sẵn nên máy POS nào cũng nghe giống nhau, không cần cài giọng tiếng Việt.
 */
const VOICE_URL = '/sounds/don-app-moi.mp3';

let ctx: AudioContext | null = null;
let voice: AudioBuffer | null = null;
let loading: Promise<void> | null = null;
let playingUntil = 0;

function getContext(): AudioContext {
  if (!ctx) {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new Ctx();
  }
  return ctx;
}

function load(): Promise<void> {
  loading ??= (async () => {
    try {
      const res = await fetch(VOICE_URL);
      if (!res.ok) throw new Error(String(res.status));
      voice = await getContext().decodeAudioData(await res.arrayBuffer());
    } catch {
      loading = null; // lần sau thử tải lại
    }
  })();
  return loading;
}

/**
 * Tải sẵn giọng nói và mở khoá âm thanh ở lần chạm đầu tiên (trình duyệt chặn
 * tiếng tới khi có người bấm vào trang). Trả về hàm dọn dẹp.
 */
export function prepareNewOrderVoice(): () => void {
  void load();
  const unlock = () => void getContext().resume().catch(() => undefined);
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  return () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
}

/** Đọc "Bạn có đơn app mới". Trả false nếu chưa phát được (để báo bằng chuông). */
export async function sayNewOrder(): Promise<boolean> {
  try {
    const c = getContext();
    // Không chờ resume(): nếu trang chưa ai chạm, promise này treo mãi.
    if (c.state !== 'running') void c.resume().catch(() => undefined);
    if (!voice) await load();
    if (!voice) return false;
    // Nhiều đơn vào cùng lúc: đọc 1 lần, không chồng tiếng.
    if (c.currentTime < playingUntil) return true;
    const src = c.createBufferSource();
    src.buffer = voice;
    src.connect(c.destination);
    src.start();
    playingUntil = c.currentTime + voice.duration;
    return true;
  } catch {
    return false;
  }
}
