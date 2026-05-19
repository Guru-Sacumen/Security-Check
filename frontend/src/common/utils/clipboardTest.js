import { logError } from './errorHandler';

// Test clipboard functionality in different environments
export const testClipboardEnvironment = () => {
  const results = {
    isSecureContext: window.isSecureContext,
    protocol: window.location.protocol,
    hostname: window.location.hostname,
    port: window.location.port,
    fullUrl: window.location.href,
    clipboardAPI: !!navigator.clipboard,
    clipboardWriteText: !!(navigator.clipboard && navigator.clipboard.writeText),
    execCommandSupported: !!document.execCommand,
  };
  
  return results;
};

// Test actual clipboard copy
export const testClipboardCopy = async (text = 'test text') => {
  const results = {
    modernAPI: false,
    execCommand: false,
    prompt: false,
    error: null
  };
  
  // Test modern API
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      results.modernAPI = true;
    }
  } catch (err) {
    logError('clipboardTest', 'Modern API failed', err);
  }
  
  // Test execCommand
  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    textArea.style.top = '-999999px';
    textArea.style.opacity = '0';
    textArea.setAttribute('readonly', '');
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    
    const successful = document.execCommand('copy');
    document.body.removeChild(textArea);
    results.execCommand = successful;
  } catch (err) {
    logError('clipboardTest', 'execCommand failed', err);
  }
  
  // Test prompt
  try {
    if (window.prompt) {
      results.prompt = true;
    }
  } catch (err) {
    logError('clipboardTest', 'Prompt failed', err);
  }
  
  return results;
};
