export function normalizePhone(input){
  // Keep it simple: remove spaces, dashes, parentheses.
  // Do not transform international country codes beyond stripping.
  if(input === undefined || input === null) return '';
  return String(input).replace(/[\s\-()]/g,'').trim();
}

export function normalizeEmail(input){
  if(input === undefined || input === null) return '';
  return String(input).trim().toLowerCase();
}

export function uid(prefix='cust'){
  return prefix + '_' + Math.random().toString(36).slice(2,9);
}

export function toISODateTime(date = new Date()){
  return date.toISOString();
}

