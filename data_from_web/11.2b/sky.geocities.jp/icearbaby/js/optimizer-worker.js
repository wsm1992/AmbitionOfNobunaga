importScripts('combat.js', 'optimizer.js');

self.onmessage = event => {
  const {id, request} = event.data;
  try {
    const search = EquipmentOptimizer.create(request);
    let lastReport = -Infinity;
    const advance = () => {
      try {
        const result = search.step(12);
        const now = performance.now();
        if (result.done || now-lastReport>=200) {
          self.postMessage({id, result});
          lastReport = now;
        }
        if (!result.done) setTimeout(advance, 0);
      } catch (error) {
        self.postMessage({id, error:String(error.message || error)});
      }
    };
    advance();
  } catch (error) {
    self.postMessage({id, error:String(error.message || error)});
  }
};
self.postMessage({ready:true});
