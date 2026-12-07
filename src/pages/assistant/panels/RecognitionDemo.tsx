import { useEffect, useRef, useState } from 'react';
import { FileImage, RotateCw, Upload } from 'lucide-react';
import { evaluateRecognizedSyntheticDocument, detectDocumentBounds, estimateDocumentImageQuality, extractSyntheticDocumentFields, loadCanvasImage, matchLogoTemplate } from '../../../studio/security/mav-image';
import { MAV_RECOGNITION_PROFILES } from '../../../studio/security/mav-profiles';
import type { AssistantConfig } from '../../../studio/types';
const basePath = import.meta.env.BASE_URL;
const secureAge = (modeId: string): 16 | 18 | null => modeId === 'spindle_0_3' ? 18 : modeId === 'spindle_0_2' ? 16 : null;
type MavResult = ReturnType<typeof evaluateRecognizedSyntheticDocument>;
export default function RecognitionDemo({config}: {config: AssistantConfig; scope?: 'mav'}) {
  const [documentBlob, setDocumentBlob] = useState<Blob | null>(null);
  const [documentPreview, setDocumentPreview] = useState('');
  const [quarterTurns, setQuarterTurns] = useState(0);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrProgress, setOcrProgress] = useState('');
  const [mavResult, setMavResult] = useState<MavResult | null>(null);
  const [ocrFields, setOcrFields] = useState<{ legalName: string | null; dateOfBirth: string | null; expiryDate: string | null } | null>(null);
  const [imageScores, setImageScores] = useState<{ quality: number; logo: number; emblem: number; bounds: string } | null>(null);
  const [recognitionError, setRecognitionError] = useState('');
  const workerRef = useRef<{ terminate: () => Promise<unknown> } | null>(null);
  useEffect(() => () => { void workerRef.current?.terminate(); }, []);
  useEffect(() => () => { if (documentPreview) URL.revokeObjectURL(documentPreview); }, [documentPreview]);
  const setImage = (blob: Blob) => {
    if (documentPreview) URL.revokeObjectURL(documentPreview);
    setDocumentBlob(blob); setDocumentPreview(URL.createObjectURL(blob)); setQuarterTurns(0);
    setMavResult(null); setOcrFields(null); setImageScores(null); setRecognitionError('');
  };

  const selectSyntheticCard = async () => {
    const response = await fetch(`${basePath}mss-recognition/synthetic-id.svg`);
    if (!response.ok) throw new Error('Synthetic demo card asset was not prepared. Restart with the local demo preparation script.');
    setImage(await response.blob());
  };

  const rotateCanvas = (source: HTMLCanvasElement, turns: number) => {
    if (turns === 0) return source;
    const output = document.createElement('canvas');
    output.width = turns % 2 ? source.height : source.width;
    output.height = turns % 2 ? source.width : source.height;
    const context = output.getContext('2d');
    if (!context) throw new Error('Image orientation could not be corrected.');
    context.translate(output.width / 2, output.height / 2); context.rotate(turns * Math.PI / 2);
    context.drawImage(source, -source.width / 2, -source.height / 2);
    return output;
  };

  const recognizeDocument = async () => {
    if (!documentBlob) return;
    setOcrBusy(true); setOcrProgress('Preparing image locally…'); setMavResult(null); setRecognitionError('');
    try {
      const rawCanvas = await loadCanvasImage(documentBlob);
      const imageCanvas = rotateCanvas(rawCanvas, quarterTurns);
      const context = imageCanvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Image processing canvas is unavailable.');
      const pixels = context.getImageData(0, 0, imageCanvas.width, imageCanvas.height);
      const quality = estimateDocumentImageQuality({ width: imageCanvas.width, height: imageCanvas.height, data: pixels.data });
      const bounds = detectDocumentBounds({ width: imageCanvas.width, height: imageCanvas.height, data: pixels.data });
      const crop = document.createElement('canvas');
      crop.width = bounds?.width ?? imageCanvas.width; crop.height = bounds?.height ?? imageCanvas.height;
      const cropContext = crop.getContext('2d', { willReadFrequently: true });
      if (!cropContext) throw new Error('Document crop could not be created.');
      cropContext.drawImage(imageCanvas, bounds?.x ?? 0, bounds?.y ?? 0, bounds?.width ?? imageCanvas.width, bounds?.height ?? imageCanvas.height, 0, 0, crop.width, crop.height);
      const profile = MAV_RECOGNITION_PROFILES.find((item) => item.id === 'synthetic-testland-id-v1');
      if (!profile?.logoAsset || !profile.emblemAsset) throw new Error('No synthetic image templates are configured.');
      setOcrProgress('Comparing the synthetic logo and emblem locally…');
      const [logo, emblem] = await Promise.all([
        matchLogoTemplate(crop, `${basePath.slice(0, -1)}${profile.logoAsset}`),
        matchLogoTemplate(crop, `${basePath.slice(0, -1)}${profile.emblemAsset}`),
      ]);
      setOcrProgress('Running browser OCR on the selected image…');
      const tesseract = await import('tesseract.js');
      const worker = await tesseract.createWorker('eng', 1, { logger: (event) => { if (event.status === 'recognizing text') setOcrProgress(`OCR ${(event.progress * 100).toFixed(0)}%…`); } });
      workerRef.current = worker;
      const result = await worker.recognize(crop);
      await worker.terminate(); workerRef.current = null;
      const fields = extractSyntheticDocumentFields(result.data.text);
      setOcrFields(fields);
      const outcome = evaluateRecognizedSyntheticDocument({
        ocrText: result.data.text, ocrConfidence: result.data.confidence,
        logoScore: logo.score, emblemScore: emblem.score, imageQuality: quality.score,
        registeredLegalName: config.profile.registeredLegalName ?? '', minimumAge: secureAge(config.intelligenceModeId),
      });
      setImageScores({ quality: quality.score, logo: logo.score, emblem: emblem.score, bounds: bounds ? `${bounds.width} × ${bounds.height}` : 'not detected' });
      setMavResult(outcome);
    } catch (error) {
      await workerRef.current?.terminate().catch(() => undefined); workerRef.current = null;
      setRecognitionError(error instanceof Error ? error.message : 'Document image recognition failed.');
    } finally { setOcrBusy(false); setOcrProgress(''); }
  };

  const ageRequirement = secureAge(config.intelligenceModeId);
  return <section className="space-y-3">
    {recognitionError && <p role="alert">{recognitionError}</p>}
      <article className="rounded-xl border border-[#DBE5EE] bg-white p-4">
        <div className="flex items-center justify-between gap-3"><h4 className="font-semibold text-[#172A45]">MAV · synthetic document</h4><span className="rounded-full bg-[#FFF7DF] px-2.5 py-1 text-[0.68rem] font-semibold text-[#7C5B12]">{mavResult?.status === 'recognition_completed' ? 'Demonstration passed · not verified' : ageRequirement === null ? 'Basic · no MAV age requirement' : `${ageRequirement}+ demo threshold`}</span></div>
        <p className="mt-2 text-[0.74rem] text-[#5B6C7F]">Only fictional Testland artwork is recognized. Your registered legal owner name is compared in memory; extracted name/date are not written to storage or sent to the backend.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => void selectSyntheticCard().catch((error) => setRecognitionError(error instanceof Error ? error.message : 'Synthetic document unavailable.'))} disabled={ocrBusy} className="inline-flex items-center gap-2 rounded-lg bg-[#174A45] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"><FileImage size={15} />Load synthetic test card</button>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#C7D2DF] px-3 py-2 text-sm font-semibold text-[#293B52]"><Upload size={15} />Choose synthetic test image<input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={ocrBusy} onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) { if (!/(synthetic|demo|fixture)/i.test(file.name)) setRecognitionError('Select a clearly labelled synthetic/demo/fixture image only. Real identity documents are out of scope.'); else if (file.size > 8 * 1024 * 1024) setRecognitionError('Synthetic test images must be 8 MB or smaller.'); else setImage(file); } event.currentTarget.value = ''; }} /></label>
          {documentBlob && <button type="button" title="Rotate preview 90 degrees" onClick={() => setQuarterTurns((turns) => (turns + 1) % 4)} disabled={ocrBusy} className="inline-flex items-center gap-2 rounded-lg border border-[#C7D2DF] px-3 py-2 text-sm font-semibold text-[#293B52]"><RotateCw size={15} />Rotate image</button>}
        </div>
        {documentPreview && <div className="mt-3 max-h-52 overflow-hidden rounded-xl border border-[#DBE5EE] bg-[#344258] p-3"><img src={documentPreview} alt="Selected local document image preview" className="mx-auto max-h-44 max-w-full object-contain" style={{ transform: `rotate(${quarterTurns * 90}deg)` }} /></div>}
        {documentBlob && <button type="button" className="mt-3 w-full rounded-lg bg-[#174A45] px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" disabled={ocrBusy} onClick={() => void recognizeDocument()}>{ocrBusy ? ocrProgress || 'Processing locally…' : 'Recognize image locally'}</button>}
        {imageScores && <div className="mt-3 grid grid-cols-2 gap-2 text-[0.7rem] text-[#46596F]"><span>Image quality: {(imageScores.quality * 100).toFixed(0)}%</span><span>Document bounds: {imageScores.bounds}</span><span>Logo match: {(imageScores.logo * 100).toFixed(0)}%</span><span>Emblem match: {(imageScores.emblem * 100).toFixed(0)}%</span></div>}
        {ocrFields && <div className="mt-3 rounded-lg bg-[#F5F8FC] p-3 text-[0.76rem] text-[#43556D]"><p><strong>OCR name:</strong> {ocrFields.legalName ?? 'Not detected'}</p><p><strong>Name match:</strong> {mavResult?.nameMatch === null ? 'Further action required' : mavResult?.nameMatch ? 'Matches registered owner' : 'Does not match'}</p><p><strong>Date of birth:</strong> {ocrFields.dateOfBirth ? 'Recognized; kept only in this page session' : 'Not detected'}</p></div>}
        {mavResult && <div role="status" className={`mt-3 rounded-lg p-3 text-[0.78rem] ${mavResult.status === 'recognition_completed' ? 'bg-[#E8F7EE] text-[#17623B]' : 'bg-[#FFF7DF] text-[#705511]'}`}><strong>Preliminary screening: {mavResult.status.replaceAll('_', ' ')}</strong><p className="mt-1">{mavResult.message}</p><p className="mt-1">{mavResult.age === null ? 'Age was not established.' : `Recognized age on ${new Date().toLocaleDateString()}: ${mavResult.age}${ageRequirement === null ? ' · Basic has no MAV age threshold' : ` · selected policy: ${ageRequirement}+`}`}</p><p className="mt-1 font-semibold">No production age attestation or Spindle clearance was created.</p></div>}
        <p className="mt-3 text-[0.68rem] leading-relaxed text-[#6D7B8D]">Tesseract runs in a browser worker. It may download its OCR engine data from its configured public CDN, but the selected image stays local. Do not select real identity documents; the real-document profile is disabled.</p>
      </article>
  </section>;
}
