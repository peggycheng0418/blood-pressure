/* Local seven-segment display recognition. No image leaves the browser. */
(function (root) {
  function integral(pixels, w, h) {
    const out = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += pixels[y * w + x];
        out[(y + 1) * (w + 1) + x + 1] = out[y * (w + 1) + x + 1] + row;
      }
    }
    return out;
  }
  function sum(ii, w, x0, y0, x1, y1) {
    return ii[y1 * (w + 1) + x1] - ii[y0 * (w + 1) + x1] - ii[y1 * (w + 1) + x0] + ii[y0 * (w + 1) + x0];
  }
  function detect(gray, w, h, threshold, dilationRadius) {
    const ii = integral(gray, w, h), mask = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - 40), x1 = Math.min(w, x + 41), y0 = Math.max(0, y - 40), y1 = Math.min(h, y + 41);
      mask[y * w + x] = gray[y * w + x] < (threshold || sum(ii, w, x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0)) - 10) ? 1 : 0;
    }
    // Remove the large LCD outline before connecting the small gaps between segments.
    const visited = new Uint8Array(w * h), outlineQueue = new Int32Array(w * h);
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i] || visited[i]) continue;
      let head=0,tail=1,x0=w,x1=0,y0=h,y1=0;outlineQueue[0]=i;visited[i]=1;
      while(head<tail){const p=outlineQueue[head++],x=p%w,y=Math.floor(p/w);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
        for(const n of [x>0?p-1:-1,x<w-1?p+1:-1,y>0?p-w:-1,y<h-1?p+w:-1])if(n>=0&&!visited[n]&&mask[n]){visited[n]=1;outlineQueue[tail++]=n;}
      }
      if(y1-y0>h*.25&&x1-x0>w*.2)for(let j=0;j<tail;j++)mask[outlineQueue[j]]=0;
    }
    const mi = integral(mask, w, h), dilated = new Uint8Array(w * h), seen = new Uint8Array(w * h), queue = new Int32Array(w * h);
    const radius = dilationRadius ?? Math.max(2, Math.round(Math.max(w, h) / 500));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      dilated[y * w + x] = sum(mi, w, Math.max(0, x - radius), Math.max(0, y - radius), Math.min(w, x + radius + 1), Math.min(h, y + radius + 1)) > 0 ? 1 : 0;
    }
    const components = [];
    for (let i = 0; i < dilated.length; i++) {
      if (!dilated[i] || seen[i]) continue;
      let head = 0, tail = 1, x0 = w, y0 = h, x1 = 0, y1 = 0;
      queue[0] = i; seen[i] = 1;
      while (head < tail) {
        const p = queue[head++], x = p % w, y = Math.floor(p / w);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        for (const n of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
          if (n >= 0 && !seen[n] && dilated[n]) { seen[n] = 1; queue[tail++] = n; }
        }
      }
      x0 += radius; x1 -= radius; y0 += radius; y1 -= radius;
      const cw = x1 - x0 + 1, ch = y1 - y0 + 1;
      if (ch < h * .028 || ch > h * .18 || cw < 5 || cw / ch > 1.05 || cw / ch < .1) continue;
      components.push({x0, x1, y0, y1, w: cw, h: ch});
    }
    const patterns = ['1110111','0010010','1011101','1011011','0111010','1101011','1101111','1010010','1111111','1111011'];
    const zones = [[.3,0,.7,.18],[0,.18,.3,.42],[.7,.18,1,.42],[.25,.42,.75,.58],[0,.58,.3,.82],[.7,.58,1,.82],[.3,.82,.7,1]];
    for (const c of components) {
      if (c.w / c.h < .32) { c.digit = 1; c.error = 0; continue; }
      const densities = zones.map(z => {
        const x0 = Math.max(0, Math.floor(c.x0 + z[0] * c.w)), x1 = Math.min(w, Math.ceil(c.x0 + z[2] * c.w));
        const y0 = Math.max(0, Math.floor(c.y0 + z[1] * c.h)), y1 = Math.min(h, Math.ceil(c.y0 + z[3] * c.h));
        return sum(mi, w, x0, y0, x1, y1) / ((x1 - x0) * (y1 - y0));
      });
      c.bits = densities.map(v => v > .28 ? '1' : '0').join('');
      const errors = patterns.map(p => densities.reduce((err, v, i) => err + (p[i] === '1' ? Math.max(0, .45 - v) : Math.max(0, v - .15)), 0));
      c.error = Math.min(...errors); c.digit = errors.indexOf(c.error);
    }
    const candidates = components.filter(c => c.error < .7), rows = [];
    for (const c of candidates.sort((a, b) => a.y0 - b.y0)) {
      const cy = (c.y0 + c.y1) / 2;
      let row = rows.find(r => Math.abs(r.cy - cy) < Math.max(c.h, r.h) * .38 && Math.min(c.h,r.h) / Math.max(c.h,r.h) > .75 && Math.min(...r.digits.map(d=>Math.max(0,c.x0-d.x1,d.x0-c.x1))) < Math.max(c.h,r.h)*.8);
      if (!row) { row = {cy, h:c.h, digits:[]}; rows.push(row); }
      row.digits.push(c);
    }
    const valid = rows.map(row => {
      const ds = row.digits.sort((a,b)=>a.x0-b.x0);
      return {...row, digits:ds, value:Number(ds.map(c=>c.digit).join('')), error:ds.reduce((v,c)=>v+c.error,0)};
    }).filter(r=>r.digits.length>=2&&r.digits.length<=3&&r.value>0&&r.value<=400);
    const triples=[];
    for(let i=0;i<valid.length;i++)for(let j=i+1;j<valid.length;j++)for(let k=j+1;k<valid.length;k++){
      const a=valid[i],b=valid[j],c=valid[k],right=r=>r.digits[r.digits.length-1].x1;
      if(a.value<=b.value||b.value>300||c.value>300||b.h/a.h<.7||b.h/a.h>1.3||c.h/b.h<.4||c.h/b.h>1.2)continue;
      if(b.cy-a.cy<a.h*.7||b.cy-a.cy>a.h*2.2||c.cy-b.cy<b.h*.6||c.cy-b.cy>b.h*2.2)continue;
      if(Math.abs(right(a)-right(b))>a.h*.5||Math.abs(right(b)-right(c))>b.h*.5)continue;
      triples.push({sys:a.value,dia:b.value,pulse:c.value,error:a.error+b.error+c.error,rows:[a,b,c]});
    }
    triples.sort((a,b)=>a.error-b.error);
    return {components, rows:valid, result:triples[0]||null};
  }
  root.SevenSegment = {detect};
  if (typeof module !== 'undefined') module.exports = {detect};
})(typeof window !== 'undefined' ? window : globalThis);
