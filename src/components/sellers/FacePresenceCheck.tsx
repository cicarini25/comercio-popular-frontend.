import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, LoaderCircle, ShieldCheck, X } from 'lucide-react';
import { FaceDetector, FilesetResolver } from '@mediapipe/tasks-vision';

type ScanStatus = 'idle' | 'starting' | 'scanning' | 'verified' | 'error';

const WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.0/wasm';
const MODEL_PATH = 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite';

interface FacePresenceCheckProps {
  context: 'seller-registration' | 'user-login';
}

export const FacePresenceCheck: React.FC<FacePresenceCheckProps> = ({ context }) => {
  const isSellerRegistration = context === 'seller-registration';
  const [scanOpen, setScanOpen] = useState(false);
  const [status, setStatus] = useState<ScanStatus>('idle');
  const [message, setMessage] = useState('A câmera só será usada depois que você clicar no botão.');
  const [faceCount, setFaceCount] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<FaceDetector | null>(null);
  const timerRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    detectorRef.current?.close();
    detectorRef.current = null;
  };

  useEffect(() => {
    if (!scanOpen) return;
    let cancelled = false;
    let stableFrames = 0;

    const run = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Este navegador não oferece acesso seguro à câmera.');
        }

        setStatus('starting');
        setMessage('Solicitando acesso temporário à câmera…');
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (!videoRef.current) throw new Error('Não foi possível preparar a visualização da câmera.');
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        setMessage('Posicione o rosto dentro do quadro. A análise acontece somente neste dispositivo.');
        const vision = await FilesetResolver.forVisionTasks(WASM_PATH);
        const detector = await FaceDetector.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_PATH, delegate: 'GPU' },
          runningMode: 'VIDEO',
          minDetectionConfidence: 0.6,
        });
        if (cancelled) {
          detector.close();
          return;
        }

        detectorRef.current = detector;
        setStatus('scanning');

        const scanFrame = () => {
          if (cancelled || !videoRef.current || !detectorRef.current) return;
          const detections = detectorRef.current.detectForVideo(videoRef.current, performance.now()).detections;
          const count = detections.length;
          setFaceCount(count);
          if (count > 0) {
            stableFrames += 1;
          } else {
            stableFrames = 0;
          }

          if (stableFrames >= 3) {
            setStatus('verified');
            setMessage('Presença facial confirmada nesta sessão. Nenhuma imagem foi enviada ou salva.');
            stopCamera();
            return;
          }
          timerRef.current = window.setTimeout(scanFrame, 180);
        };

        scanFrame();
      } catch (error) {
        if (cancelled) return;
        stopCamera();
        setStatus('error');
        setMessage(error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'A permissão da câmera foi recusada. Você pode tentar novamente quando quiser.'
          : error instanceof Error ? error.message : 'Não foi possível iniciar o Face Scan neste navegador.');
      }
    };

    void run();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [scanOpen]);

  useEffect(() => () => stopCamera(), []);

  const closeScan = () => {
    stopCamera();
    setScanOpen(false);
    if (status !== 'verified') setStatus('idle');
  };

  return (
    <>
      <section className="face-presence-card rounded-2xl border border-teal-200 bg-teal-50/40 p-4 sm:p-5" aria-labelledby="face-presence-title" aria-describedby="face-presence-description">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-800" aria-hidden="true">
            <ShieldCheck size={21} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold tracking-wide text-teal-800">{isSellerRegistration ? 'Cadastro do vendedor' : 'Acesso à sua conta'}</p>
            <h3 id="face-presence-title" className="mt-1 text-lg font-semibold leading-snug text-neutral-900">Verificação de presença</h3>
          </div>
        </div>
        <p id="face-presence-description" className="mt-3 text-sm leading-relaxed text-neutral-700">
          {isSellerRegistration ? 'Use a câmera para confirmar sua presença antes de enviar o cadastro da loja.' : 'Use a câmera para confirmar sua presença durante o acesso à sua conta.'}
        </p>
        <p className="mt-2 text-sm leading-relaxed text-neutral-600">Não pedimos documentos. Fotos e vídeos não são enviados nem armazenados.</p>
        <div className="mt-4">
          {status === 'verified' ? (
            <div role="status" className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-100/60 p-3 text-sm font-semibold text-teal-900">
              <CheckCircle2 size={19} className="shrink-0" /> Presença confirmada nesta sessão
            </div>
          ) : (
            <button type="button" onClick={() => { setStatus('idle'); setScanOpen(true); }} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700">
              <Camera size={19} aria-hidden="true" /> Iniciar Face Scan
            </button>
          )}
        </div>
      </section>

      {scanOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-neutral-950/70 p-4" role="dialog" aria-modal="true" aria-labelledby="face-scan-dialog-title">
          <section className="w-full max-w-lg max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl bg-white shadow-2xl">
            <header className="flex items-start justify-between gap-4 bg-teal-950 px-5 py-4 text-white">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-widest text-teal-300">Processamento local</p>
                <h2 id="face-scan-dialog-title" className="mt-1 text-lg font-semibold">Face Scan de presença</h2>
              </div>
              <button type="button" onClick={closeScan} aria-label="Fechar Face Scan" className="rounded-full p-2 text-teal-100 hover:bg-white/10"><X size={19} /></button>
            </header>
            <div className="space-y-4 p-5">
              <div className="relative aspect-video overflow-hidden rounded-2xl bg-neutral-950">
                <video ref={videoRef} muted playsInline className="h-full w-full object-cover" aria-label="Visualização temporária da câmera" />
                {(status === 'starting' || status === 'scanning') && <div className="pointer-events-none absolute inset-0 flex items-center justify-center"><div className="h-44 w-36 rounded-[45%] border-2 border-teal-300 shadow-[0_0_0_999px_rgba(0,0,0,0.28)]" /></div>}
                {status === 'verified' && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-teal-950/85 text-center text-white"><CheckCircle2 size={42} className="text-teal-300" /><strong>Presença confirmada</strong></div>}
                {status === 'error' && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-neutral-950/85 px-6 text-center text-white"><AlertTriangle size={34} className="text-amber-300" /><strong>Câmera indisponível</strong></div>}
              </div>
              <div className="flex items-start gap-3 rounded-2xl bg-neutral-50 p-3 text-sm leading-6 text-neutral-700">
                {status === 'starting' ? <LoaderCircle size={17} className="mt-0.5 shrink-0 animate-spin text-teal-700" /> : status === 'error' ? <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-600" /> : <ShieldCheck size={17} className="mt-0.5 shrink-0 text-teal-700" />}
                <p>{message}{status === 'scanning' && faceCount > 0 ? ` Rosto detectado (${faceCount}).` : ''}</p>
              </div>
              <p className="text-[11px] leading-5 text-neutral-500">A verificação confirma apenas presença diante da câmera. Ela não confirma nome, CPF, identidade civil ou titularidade de conta.</p>
              <div className="flex justify-end gap-2">
                {status === 'error' && <button type="button" onClick={() => { setScanOpen(false); window.setTimeout(() => setScanOpen(true), 0); }} className="rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800">Tentar novamente</button>}
                <button type="button" onClick={closeScan} className="rounded-xl border border-neutral-200 px-4 py-2.5 text-sm font-semibold text-neutral-700 hover:bg-neutral-50">Fechar</button>
              </div>
            </div>
          </section>
        </div>
      )}
    </>
  );
};
