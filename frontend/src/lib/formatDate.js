export const formatDate = (value) => {
  if (!value) return '—';

  let date;

  if (typeof value === 'object') {
    const seconds = value._seconds ?? value.seconds;

    date = seconds
      ? new Date(seconds * 1000)
      : new Date(value);
  } else if (typeof value === 'number') {
    date = new Date(value < 1000000000000 ? value * 1000 : value);
  } else {
    date = new Date(value);
  }

  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString(undefined, {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
};

export default formatDate;
