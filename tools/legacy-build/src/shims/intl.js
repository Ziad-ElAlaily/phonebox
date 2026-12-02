// Intl for the legacy panel. Chromium 30 may come without Intl at all (it depends on the WebView build) and has no
// formatToParts (Chromium 57). The panel calls Intl.DateTimeFormat / NumberFormat for clocks, dates, prices and the
// AM/PM label; time zones are tried inside try/catch already. This keeps those calls working: a missing Intl gets a
// small stand-in on top of toLocale*String, and formatToParts is rebuilt from format().

/** The order of numeric fields in the en-GB style output the panel asks formatToParts for ("01/12/2026, 14:05:09"). */
const NUMERIC_ORDER = ['day', 'month', 'year', 'hour', 'minute', 'second'];

function formatToParts(date) {
  const text = this.format(date);
  const options = this.resolvedOptions ? this.resolvedOptions() : {};
  const fields = NUMERIC_ORDER.filter((name) => options[name] !== undefined);
  const parts = [];
  const tokens = text.match(/\d+|[^\d\s:/.,]+|[\s:/.,]+/g) || [];
  tokens.forEach((token) => {
    if (/^\d+$/.test(token)) parts.push({ type: fields.shift() || 'literal', value: token });
    else if (/^[\s:/.,]+$/.test(token)) parts.push({ type: 'literal', value: token });
    else parts.push({ type: options.hour12 || options.hour12 === undefined ? 'dayPeriod' : 'literal', value: token });
  });
  return parts;
}

function standIn() {
  function DateTimeFormat(locale, options) {
    if (!(this instanceof DateTimeFormat)) return new DateTimeFormat(locale, options);
    this.locale = locale;
    this.options = options || {};
    if (this.options.timeZone && this.options.timeZone !== 'UTC') throw new RangeError('Unsupported time zone');
  }
  DateTimeFormat.prototype.format = function (date) {
    const d = date === undefined ? new Date() : new Date(date);
    const o = this.options;
    const wantsDate = o.year || o.month || o.day || o.weekday;
    const wantsTime = o.hour || o.minute || o.second;
    if (wantsDate && !wantsTime) return d.toLocaleDateString();
    if (wantsTime && !wantsDate) return d.toLocaleTimeString();
    return d.toLocaleString();
  };
  DateTimeFormat.prototype.resolvedOptions = function () {
    const copy = { locale: this.locale || 'en-GB', timeZone: this.options.timeZone };
    Object.keys(this.options).forEach((k) => { copy[k] = this.options[k]; });
    return copy;
  };
  DateTimeFormat.prototype.formatToParts = function (date) {
    const d = date === undefined ? new Date() : new Date(date);
    const o = this.options;
    const utc = o.timeZone === 'UTC' ? 'UTC' : '';
    const hour = d['get' + utc + 'Hours']();
    const values = {
      day: d['get' + utc + 'Date'](),
      month: d['get' + utc + 'Month']() + 1,
      year: d['get' + utc + 'FullYear'](),
      hour: o.hour12 ? hour % 12 || 12 : hour,
      minute: d['get' + utc + 'Minutes'](),
      second: d['get' + utc + 'Seconds'](),
    };
    const parts = NUMERIC_ORDER.filter(name => o[name]).map(name => ({
      type: name,
      value: (o[name] === '2-digit' && values[name] < 10 ? '0' : '') + values[name],
    }));
    if (o.hour12) parts.push({ type: 'dayPeriod', value: hour < 12 ? 'AM' : 'PM' });
    return parts;
  };

  function NumberFormat(locale, options) {
    if (!(this instanceof NumberFormat)) return new NumberFormat(locale, options);
    this.options = options || {};
  }
  NumberFormat.prototype.format = function (n) {
    const o = this.options;
    const digits = o.maximumFractionDigits === undefined ? 3 : o.maximumFractionDigits;
    const amount = Number(n).toFixed(Math.min(digits, 20));
    const fixed = amount.indexOf('.') < 0 ? amount : amount.replace(/\.?0+$/, '');
    return o.style === 'currency' && o.currency ? fixed + ' ' + o.currency : fixed;
  };

  return { DateTimeFormat, NumberFormat };
}

if (typeof window.Intl === 'undefined') window.Intl = standIn();
else if (window.Intl.DateTimeFormat && !window.Intl.DateTimeFormat.prototype.formatToParts) {
  window.Intl.DateTimeFormat.prototype.formatToParts = formatToParts;
}
