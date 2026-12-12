(() => {
  const $ = (selector) => document.querySelector(selector);
  const listen = $('#listen');
  const transcript = $('#transcript-text');
  const status = $('#inline-status');
  const toast = $('#toast');
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognizer = null;
  let torchStream = null;
  let torchOn = false;
  let timerInterval = null;
  let toastTimeout = null;
  let voicePackState = 'checking';

  function sayStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('error', isError);
  }
  function notify(message) {
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => toast.classList.remove('show'), 2600);
  }
  function normalise(text) {
    return text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function durationFrom(text) {
    const match = text.match(/(?:for\s+)?(\d+)\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)/i);
    if (match) {
      const unit = match[2].toLowerCase();
      return Number(match[1]) * (unit.startsWith('h') ? 3600 : unit.startsWith('m') ? 60 : 1);
    }
    const words = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30 };
    const phrase = normalise(text);
    for (const [word, amount] of Object.entries(words)) {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const found = phrase.match(new RegExp(`(?:for )?${escaped} (seconds?|secs?|minutes?|mins?|hours?|hrs?)`));
      if (found) return amount * (found[1].startsWith('h') ? 3600 : found[1].startsWith('m') ? 60 : 1);
    }
    return 120;
  }
  function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  function setTimer(seconds) {
    seconds = Math.max(1, Math.min(180 * 60, Math.floor(seconds)));
    clearInterval(timerInterval);
    const countdown = $('#timer-countdown');
    const until = Date.now() + seconds * 1000;
    $('#timer-overlay').hidden = false;
    countdown.hidden = false;
    $('#timer-state').textContent = `${Math.ceil(seconds / 60)} min timer`;
    function tick() {
      const remaining = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      countdown.textContent = formatTime(remaining);
      if (!remaining) {
        clearInterval(timerInterval);
        timerInterval = null;
        $('#timer-state').textContent = 'Timer finished';
        notify('Timer finished');
        if ('vibrate' in navigator) navigator.vibrate([180, 90, 180]);
        sayStatus('Timer finished.');
      }
    }
    tick();
    timerInterval = setInterval(tick, 250);
    sayStatus(`Timer set for ${Math.ceil(seconds / 60)} minute${seconds >= 120 ? 's' : ''}.`);
  }
  function openTimer(seconds) {
    $('#timer-overlay').hidden = false;
    if (seconds) setTimer(seconds);
    else $('#timer-countdown').hidden = true;
    $('#timer-minutes').focus();
  }

  async function flashlight(on) {
    if (on === torchOn) {
      notify(`Flashlight is already ${on ? 'on' : 'off'}.`);
      return;
    }
    if (on) {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Flashlight control is not available in this browser.');
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      const track = stream.getVideoTracks()[0];
      const capabilities = track.getCapabilities?.();
      if (!capabilities?.torch) {
        stream.getTracks().forEach((item) => item.stop());
        throw new Error('This browser or camera does not expose flashlight control.');
      }
      try {
        await track.applyConstraints({ advanced: [{ torch: true }] });
        torchStream = stream;
        torchOn = true;
        $('#torch-toggle').classList.add('active');
        $('#torch-state').textContent = 'On · tap to turn off';
        notify('Flashlight on');
        sayStatus('Flashlight is on.');
      } catch (error) {
        stream.getTracks().forEach((item) => item.stop());
        throw new Error('Could not switch on the flashlight. Check camera permission.');
      }
    } else {
      if (torchStream) torchStream.getTracks().forEach((track) => track.stop());
      torchStream = null;
      torchOn = false;
      $('#torch-toggle').classList.remove('active');
      $('#torch-state').textContent = 'Off · tap to turn on';
      notify('Flashlight off');
      sayStatus('Flashlight is off.');
    }
  }

  async function executeCommand(raw) {
    const text = normalise(raw);
    if (!text) return;
    transcript.textContent = `“${raw}”`;
    try {
      if (/(flashlight|flash light|torch)/.test(text)) {
        const off = /\b(off|stop|disable)\b/.test(text);
        const on = /\b(on|start|enable|turn on)\b/.test(text);
        if (!off && !on) {
          await flashlight(!torchOn);
        } else {
          await flashlight(on && !off);
        }
      } else if (/\b(vibrate|vibration|buzz|pulse)\b/.test(text)) {
        if (navigator.vibrate) {
          navigator.vibrate([100, 60, 170]);
          sayStatus('Sent a short vibration pulse.');
          notify('Vibration sent');
        } else {
          throw new Error('Vibration is not supported by this browser or device.');
        }
      } else if (/\b(timer|countdown|remind me)\b/.test(text)) {
        const seconds = durationFrom(text);
        setTimer(seconds);
        notify(`Timer set for ${Math.ceil(seconds / 60)} minute${seconds >= 120 ? 's' : ''}`);
      } else if (/\b(dialer|phone|call|telephone)\b/.test(text)) {
        sayStatus('Opening your phone dialer…');
        notify('Opening phone dialer');
        window.location.href = 'tel:';
      } else {
        throw new Error('I don’t know that action yet. Try a flashlight, timer, vibration, or dialer command.');
      }
    } catch (error) {
      sayStatus(error.message || 'That action is not available on this device.', true);
      notify(error.message || 'Action unavailable');
    }
  }

  function hasOfflineRecognition() {
    if (!Recognition) return false;
    try {
      const probe = new Recognition();
      return 'processLocally' in probe;
    } catch (_) {
      return false;
    }
  }
  function recognitionError(error) {
    const messages = {
      'not-allowed': 'Microphone permission is blocked. Allow it in your browser settings.',
      'service-not-allowed': 'The browser did not allow its speech service.',
      'language-not-supported': 'Install an offline English speech pack in your browser or Android settings.',
      'no-speech': 'No speech heard. Tap and try again.',
      'audio-capture': 'No microphone is available.',
      'network': 'Offline speech recognition is unavailable. No cloud fallback was used.'
    };
    sayStatus(messages[error] || 'Offline voice recognition stopped. You can still use the quick controls.', true);
    listen.classList.remove('listening');
  }
  async function setupVoice() {
    if (!Recognition) {
      $('#engine-tag').innerHTML = '<i></i> NOT AVAILABLE';
      $('#listen-hint').textContent = 'Offline voice is not supported in this browser';
      sayStatus('Try an Android browser that supports on-device speech recognition. Quick controls still work.');
      return;
    }
    if (!hasOfflineRecognition()) {
      $('#engine-tag').innerHTML = '<i></i> OFFLINE ENGINE NEEDED';
      $('#listen-hint').textContent = 'This browser has no local speech engine';
      sayStatus('For privacy, voice is disabled rather than sending audio online. Try a compatible Android browser with an offline language pack.');
      return;
    }
    try {
      const check = await Recognition.available({ langs: ['en-US'], processLocally: true });
      if (check === 'available' || check === 'installed') {
        voicePackState = 'ready';
        $('#engine-tag').classList.add('ready');
        $('#engine-tag').innerHTML = '<i></i> OFFLINE READY';
        $('#listen-hint').textContent = 'Tap to speak · audio stays on this device';
        $('#install-pack').hidden = true;
        sayStatus('Offline speech engine ready.');
      } else if (check === 'downloadable' && typeof Recognition.install === 'function') {
        voicePackState = 'downloadable';
        $('#engine-tag').innerHTML = '<i></i> DOWNLOAD LANGUAGE PACK';
        $('#listen-hint').textContent = 'One-time download required · then works offline';
        $('#install-pack').hidden = false;
        sayStatus('Install the English speech pack once while online. Recognition will then run on this device.');
      } else {
        voicePackState = 'missing';
        $('#engine-tag').innerHTML = '<i></i> LANGUAGE PACK NEEDED';
        $('#listen-hint').textContent = 'Install the English offline speech pack first';
        sayStatus('An on-device speech API is available, but its English pack is not installed. Install it in browser or Android language settings.');
      }
    } catch (_) {
      $('#engine-tag').innerHTML = '<i></i> OFFLINE STATUS UNKNOWN';
      $('#listen-hint').textContent = 'Tap to check the local speech engine';
      sayStatus('Speech can only start in on-device mode. If the local language pack is missing, recognition will stop without using the network.');
    }
  }

  async function installLanguagePack() {
    if (voicePackState !== 'downloadable' || typeof Recognition?.install !== 'function') return;
    try {
      sayStatus('Downloading the on-device English pack…');
      $('#engine-tag').innerHTML = '<i></i> INSTALLING';
      $('#install-pack').disabled = true;
      const installed = await Recognition.install({ langs: ['en-US'] });
      if (!installed) throw new Error('The offline language pack could not be installed.');
      voicePackState = 'ready';
      $('#engine-tag').classList.add('ready');
      $('#engine-tag').innerHTML = '<i></i> OFFLINE READY';
      $('#listen-hint').textContent = 'Tap to speak · audio stays on this device';
      $('#install-pack').hidden = true;
      sayStatus('Offline English pack installed on this device.');
      notify('Offline English speech is ready');
    } catch (error) {
      voicePackState = 'missing';
      $('#engine-tag').innerHTML = '<i></i> PACK INSTALL FAILED';
      $('#install-pack').hidden = true;
      sayStatus(error.message || 'Could not install the offline speech pack.', true);
    } finally {
      $('#install-pack').disabled = false;
    }
  }
  $('#install-pack').addEventListener('click', installLanguagePack);

  listen.addEventListener('click', async () => {
    if (!Recognition || !hasOfflineRecognition()) {
      sayStatus('Your browser does not expose offline speech recognition. No audio was sent. Use a compatible Android browser or quick controls.', true);
      return;
    }
    if (voicePackState === 'downloadable') {
      await installLanguagePack();
      return;
    }
    if (voicePackState === 'missing') {
      sayStatus('Install the offline English speech pack in your browser or Android settings before using voice.', true);
      return;
    }
    try {
      recognizer = new Recognition();
      recognizer.lang = 'en-US';
      recognizer.continuous = false;
      recognizer.interimResults = true;
      recognizer.maxAlternatives = 1;
      recognizer.processLocally = true;
      recognizer.onstart = () => {
        listen.classList.add('listening');
        sayStatus('Listening on this device…');
        $('#engine-tag').classList.add('ready');
      };
      recognizer.onresult = (event) => {
        let finalText = '';
        let interimText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i];
          if (item.isFinal) finalText += item[0].transcript;
          else interimText += item[0].transcript;
        }
        if (interimText) transcript.textContent = `“${interimText}…”`;
        if (finalText) executeCommand(finalText.trim());
      };
      recognizer.onerror = (event) => recognitionError(event.error);
      recognizer.onend = () => listen.classList.remove('listening');
      recognizer.start();
    } catch (_) {
      sayStatus('Could not start local speech recognition. Check for an installed offline language pack.', true);
      listen.classList.remove('listening');
    }
  });

  $('#torch-toggle').addEventListener('click', () => flashlight(!torchOn).catch((error) => {
    sayStatus(error.message, true);
    $('#torch-state').textContent = 'Unavailable here';
    notify(error.message);
  }));
  $('#vibrate-button').addEventListener('click', () => executeCommand('vibrate'));
  $('#timer-button').addEventListener('click', () => openTimer());
  $('#close-timer').addEventListener('click', () => { $('#timer-overlay').hidden = true; });
  $('#timer-overlay').addEventListener('click', (event) => { if (event.target === $('#timer-overlay')) $('#timer-overlay').hidden = true; });
  document.querySelectorAll('.timer-options button').forEach((button) => button.addEventListener('click', () => setTimer(Number(button.dataset.seconds))));
  $('#start-custom-timer').addEventListener('click', () => {
    const minutes = Number($('#timer-minutes').value);
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 180) {
      sayStatus('Choose a timer from 1 to 180 minutes.', true);
      return;
    }
    setTimer(minutes * 60);
  });
  $('#timer-minutes').addEventListener('keydown', (event) => { if (event.key === 'Enter') $('#start-custom-timer').click(); });
  document.querySelectorAll('.command-row').forEach((button) => button.addEventListener('click', () => executeCommand(button.dataset.command)));

  window.addEventListener('pagehide', () => {
    if (torchStream) torchStream.getTracks().forEach((track) => track.stop());
    clearInterval(timerInterval);
    if (recognizer) try { recognizer.abort(); } catch (_) { /* already stopped */ }
  });
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  if (!navigator.onLine) $('#privacy-label').textContent = 'OFFLINE · PRIVATE';
  window.addEventListener('offline', () => { $('#privacy-label').textContent = 'OFFLINE · PRIVATE'; });
  window.addEventListener('online', () => { $('#privacy-label').textContent = 'PRIVATE BY DESIGN'; });
  setupVoice();
})();
