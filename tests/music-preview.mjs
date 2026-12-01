// Capture the production synthesizer, including its compressor, for listening on a phone.
import fs from 'node:fs/promises';
import { connectBrowser } from './cdp.mjs';
const b = await connectBrowser('http://127.0.0.1:18801', 'build-browser/audio');
try {
  await b.send('Page.enable');
  await b.send('Runtime.enable');
  await b.send('Page.navigate', { url: 'http://127.0.0.1:18800/build.json' });
  await b.wait("location.pathname==='/build.json'");
  await b.js(`(async()=>{
    const original=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(target,...rest){
      if(target instanceof AudioDestinationNode){
        window.stream=target.context.createMediaStreamDestination();
        original.call(this,stream);
        window.analyzer=target.context.createAnalyser();analyzer.fftSize=4096;original.call(this,analyzer);
      }
      return original.call(this,target,...rest);
    };
    window.sound=(await import('/audio.mjs')).createAudio();
    sound.unlock();sound.setVolumes(70,65);
    window.parts=[];window.rec=new MediaRecorder(stream.stream,{mimeType:'audio/webm;codecs=opus',audioBitsPerSecond:96000});
    rec.ondataavailable=e=>parts.push(e.data);rec.start();
    window.measure=async()=>{let low=0,mid=0,peak=0;
      const samples=new Float32Array(analyzer.fftSize),freq=new Float32Array(analyzer.frequencyBinCount);
      for(let n=0;n<28;n++){
        await new Promise(r=>setTimeout(r,180));
        analyzer.getFloatTimeDomainData(samples);analyzer.getFloatFrequencyData(freq);
        for(const s of samples)peak=Math.max(peak,Math.abs(s));
        for(let k=1;k<freq.length;k++){const hz=k*analyzer.context.sampleRate/analyzer.fftSize;
          if(hz>=55 && hz<350)low+=10**(freq[k]/10);
          if(hz>=350 && hz<4000)mid+=10**(freq[k]/10);}
      }return {low,mid,peak};};
  })()`);
  for (const song of ['menu', 'classic', 'volcano', 'jungle', 'ice', 'lab', 'desert']) {
    const result = await b.js(
      `(async()=>{sound.music(${JSON.stringify(song)});return measure()})()`,
    );
    console.log(song, result);
    // Compare bands to the cue itself so a deliberately softer piano part
    // isn't judged against the absolute level of the rock drums.
    const bassShare = result.low / (result.low + result.mid);
    if (!(bassShare > 0.1 && bassShare < 0.995 && result.peak > 0.035 && result.peak < 1))
      throw Error(song + ' mix is missing bass, melody or headroom');
  }
  const base64 =
    await b.js(`(async()=>{await new Promise(r=>{rec.onstop=r;rec.stop()});sound.music(null);
    const file=new FileReader();return new Promise(r=>{file.onload=()=>r(file.result.split(',')[1]);file.readAsDataURL(new Blob(parts));});})()`);
  await fs.writeFile(
    'build-browser/audio/blastirmish-soundtrack-preview.webm',
    Buffer.from(base64, 'base64'),
  );
} finally {
  b.close();
}
