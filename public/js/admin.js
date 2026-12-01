(function () {
  const rowsEl = document.getElementById('rows');
  const messageEl = document.getElementById('message');

  function show(text, isError) {
    messageEl.textContent = text;
    messageEl.style.color = isError ? '#b00020' : '#0a7a2f';
  }

  function getToken() {
    let token = sessionStorage.getItem('adminToken');
    if (!token) {
      token = prompt('Admin token:') || '';
      sessionStorage.setItem('adminToken', token);
    }
    return token;
  }

  async function api(method, path, body) {
    const res = await fetch(`/api/admin${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'x-admin-token': getToken() },
      body: method === 'GET' ? undefined : JSON.stringify(body || {}),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      sessionStorage.removeItem('adminToken'); // ask again next time
      throw new Error('Wrong admin token');
    }
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }

  function cell(text) {
    const td = document.createElement('td');
    td.textContent = text ?? '-';
    return td;
  }

  function button(label, onClick) {
    const b = document.createElement('button');
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  async function act(label, path, body) {
    try {
      show(`${label}...`);
      const data = await api('POST', path, body);
      show(`${label} done: ${data.status}`);
      await load();
    } catch (err) {
      show(err.message, true);
    }
  }

  function renderRow(p) {
    const tr = document.createElement('tr');
    tr.append(cell(p.paypalOrderId), cell(p.mode), cell(p.productId), cell(`${p.amount} ${p.currency}`));

    const statusTd = cell(p.status);
    statusTd.className = `status ${p.status}`;
    tr.append(statusTd, cell(p.authorizationId));

    const actions = document.createElement('td');

    if (p.mode === 'manual' && p.status === 'AUTHORIZED') {
      const amountInput = document.createElement('input');
      amountInput.className = 'amount';
      amountInput.placeholder = 'full';
      amountInput.title = 'Leave empty for full capture, or enter a partial amount like 6.00';

      actions.append(
        amountInput,
        button('Capture', () => {
          if (!confirm(`Capture payment ${p.paypalOrderId}?`)) return;
          act('Capture', `/payments/${p.paypalOrderId}/capture`,
            amountInput.value ? { amount: amountInput.value } : {});
        }),
        button('Void', () => {
          if (!confirm(`Void authorization ${p.paypalOrderId}? The buyer will not be charged.`)) return;
          act('Void', `/payments/${p.paypalOrderId}/void`);
        })
      );
    } else if (p.status === 'CAPTURED') {
      actions.append(
        button('Refund', () => {
          if (!confirm(`Refund the full amount of ${p.paypalOrderId}?`)) return;
          act('Refund', `/payments/${p.paypalOrderId}/refund`, { note: 'Refund by admin' });
        })
      );
    } else {
      actions.textContent = '-';
    }

    tr.append(actions);
    return tr;
  }

  async function load() {
    try {
      const items = await api('GET', '/payments');
      rowsEl.replaceChildren(...items.map(renderRow));
      if (!items.length) show('No payments yet.');
    } catch (err) {
      show(err.message, true);
    }
  }

  document.getElementById('btn-refresh').addEventListener('click', load);
  document.getElementById('btn-logout').addEventListener('click', () => {
    sessionStorage.removeItem('adminToken');
    load();
  });

  load();
})();