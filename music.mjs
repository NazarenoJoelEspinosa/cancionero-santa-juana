const LATIN=["Do","Re","Mi","Fa","Sol","La","Si"];
const LETTERS=["C","D","E","F","G","A","B"];
const STEPS=[0,2,4,5,7,9,11];
const SHARP=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const FLAT=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const ROOT="(Sol|Do|Re|Mi|Fa|La|Si|[A-G])([#b♯♭]?)";
const SUFFIX="((?:(?:maj|min|dim|aug|sus|add|M|m|°|ø|[+−-])|(?:[#b]?[0-9]{1,2})|(?:\\([#b0-9,]+\\)))*)";
const CHORD=new RegExp("^"+ROOT+SUFFIX+"(?:/"+ROOT+")?$","i");
const bounded = value => Number.isInteger(value) && Math.abs(value)<=12 ? value : 0;

function shiftNote(name,accidental,steps) {
  const latin=name.length>1;
  const names=latin?LATIN:LETTERS;
  const original=names.findIndex(n=>n.toLowerCase()===name.toLowerCase());
  const sign=["#","♯"].includes(accidental)?1:["b","♭"].includes(accidental)?-1:0;
  const pitch=(STEPS[original]+sign+steps+24)%12;
  const spelling=(sign<0 || (sign===0&&steps<0)?FLAT:SHARP)[pitch];
  const note=names[LETTERS.indexOf(spelling[0])];
  return (latin && name===name.toUpperCase()?note.toUpperCase():note)+spelling.slice(1);
}

function chordAt(token,steps) {
  const found=token.match(CHORD);
  if(!found)return token;
  const [,root,sign,suffix,bass,bassSign]=found;
  return shiftNote(root,sign,steps)+suffix+(bass?"/"+shiftNote(bass,bassSign,steps):"");
}

export function printScoreGroups(score) {
  const groups=[];
  let chords=[];
  for(const line of score.split(/\r?\n/)){
    const tokens=line.split(/[\s|:]+/).filter(Boolean);
    const chordLine=tokens.length&&tokens.every(token=>{
      const chord=token.replace(/^\(|\)$/g,"");
      return CHORD.test(chord)||chord.split("/").every(part=>CHORD.test(part));
    });
    if(chordLine){chords.push(line);continue;}
    if(!line.trim()&&chords.length){chords.push(line);continue;}
    groups.push([...chords,line].join("\n"));
    chords=[];
  }
  if(chords.length)groups.push(chords.join("\n"));
  return groups;
}

export function transposeScore(score,steps) {
  steps=bounded(steps);
  if(!steps||!score)return score??"";
  return score.split("\n").map(line=>{
    const pieces=line.split(/(\s+|[|:])/);
    const tokens=pieces.filter(part=>part.trim()&&!/^[|:]$/.test(part));
    if(!tokens.length||!tokens.every(part=>CHORD.test(part))) {
      return line.replace(/\[([^\[\]\n]+)\]/g,(whole,chord)=>CHORD.test(chord)?"["+chordAt(chord,steps)+"]":whole);
    }
    return pieces.map((part,i)=>{
      if(!CHORD.test(part))return part;
      const next=chordAt(part,steps);
      if(!/^ +$/.test(pieces[i+1]??""))return next;
      const width=Math.max(1,pieces[i+1].length+part.length-next.length);
      pieces[i+1]=" ".repeat(width);
      return next;
    }).join("");
  }).join("\n");
}

export function shiftedTone(tone="",steps=0) {
  if(!steps)return tone||"Tono sin indicar";
  if(CHORD.test(tone))return chordAt(tone,steps);
  const named=tone.match(new RegExp("^"+ROOT+"( +(mayor|menor))$","i"));
  if(named)return shiftNote(named[1],named[2],steps)+named[3];
  return (tone?tone+" · ":"")+(steps>0?"+":"")+steps+" semitono"+(Math.abs(steps)===1?"":"s");
}
