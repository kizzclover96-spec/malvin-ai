import kokoroLicense from './LICENSE-KOKORO.txt?raw';
import onnxLicense from './LICENSE-KOKORO-ONNX.txt?raw';

export default function SophieAttribution(){
  return <section id="sophie" aria-label="Sophie voice attribution" style={{marginTop:20,lineHeight:1.6}}>
    <h3>Sophie voice attribution</h3>
    <p>Sophie is Malvin’s name for synthetic recordings generated with Kokoro-82M v1.0 and the af_heart preset, using kokoro-onnx 0.6.1. The original model and voice assets retain their respective rights. Malvin claims no exclusive ownership of them.</p>
    <p><a href="https://huggingface.co/hexgrad/Kokoro-82M">Kokoro-82M</a> declares Apache License 2.0. <a href="https://github.com/thewh1teagle/kokoro-onnx">kokoro-onnx</a> is MIT licensed, copyright © 2025 github.com/thewh1teagle.</p>
    <p>Commercial distribution of Sophie remains pending clarification of the af_heart voice assets and generated recording rights. <a href="https://github.com/thewh1teagle/kokoro-onnx/issues/214">Upstream licensing discussion</a>.</p>
    <details><summary>Kokoro — Apache License 2.0</summary><pre tabIndex={0} style={{whiteSpace:'pre-wrap',maxHeight:280,overflow:'auto',fontSize:12}}>{kokoroLicense}</pre></details>
    <details><summary>kokoro-onnx — MIT License</summary><pre tabIndex={0} style={{whiteSpace:'pre-wrap',maxHeight:280,overflow:'auto',fontSize:12}}>{onnxLicense}</pre></details>
  </section>;
}
