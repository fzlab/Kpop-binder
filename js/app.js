import { StorageAPI, compressImage } from './storage.js';
import { initGallery3D } from './gallery3d.js';

const PLACEHOLDER_IMG =
  'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300"><rect width="300" height="300" fill="%23FCE7F3"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="44">💿</text></svg>';

const STATUS_LABELS = {
  paid_unshipped: 'Pagado / No enviado',
  in_transit: 'En tránsito',
  received: 'Recibido'
};

let viewer3D;

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2200);
}

// Tema Claro / Oscuro
function initTheme() {
  const saved = localStorage.getItem('kbinder_theme') || 'light';
  document.documentElement.setAttribute('data-theme', saved);
  document.getElementById('themeIcon').textContent = saved === 'dark' ? '☀️' : '🌙';

  document.getElementById('themeToggle').addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('kbinder_theme', next);
    document.getElementById('themeIcon').textContent = next === 'dark' ? '☀️' : '🌙';
  });
}

// Navegación SPA
function initNavigation() {
  const navBtns = document.querySelectorAll('.nav-item');
  const views = document.querySelectorAll('.view');

  navBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      navBtns.forEach((b) => b.classList.remove('active'));
      views.forEach((v) => v.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.target).classList.add('active');
    });
  });
}

// Modal y Formularios
function initModalAndForms() {
  const modal = document.getElementById('modalForm');
  const formItem = document.getElementById('formItem');
  const formOrder = document.getElementById('formOrder');
  const segBtns = document.querySelectorAll('.seg-btn');
  const catSelect = document.getElementById('itemCategorySelect');
  const pcExtra = document.getElementById('photocardExtraFields');

  document.getElementById('fabAdd').addEventListener('click', () => modal.classList.remove('hidden'));
  document.getElementById('closeModalForm').addEventListener('click', () => modal.classList.add('hidden'));

  segBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      segBtns.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const isItem = btn.dataset.formType === 'item';
      formItem.classList.toggle('hidden', !isItem);
      formOrder.classList.toggle('hidden', isItem);
    });
  });

  catSelect.addEventListener('change', () => {
    pcExtra.classList.toggle('hidden', catSelect.value !== 'photocard');
  });

  // Guardar Ítem (Colección o Wishlist)
  formItem.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(formItem);
    const photoFile = fd.get('photo');
    const imageBlob = await compressImage(photoFile);

    const record = {
      id: crypto.randomUUID(),
      status: fd.get('status'),
      category: fd.get('category'),
      group: fd.get('group').trim(),
      artist: fd.get('artist').trim(),
      name: fd.get('name').trim(),
      price: parseFloat(fd.get('price')) || 0,
      finish: fd.get('finish') || 'normal',
      imageBlob,
      createdAt: new Date().toISOString()
    };

    await StorageAPI.put('items', record);
    formItem.reset();
    modal.classList.add('hidden');
    showToast('Guardado en tu Binder ✨');
    renderAll();
  });

  // Guardar Pedido
  formOrder.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(formOrder);
    const record = {
      id: crypto.randomUUID(),
      orderNumber: fd.get('orderNumber').trim(),
      store: fd.get('store').trim(),
      description: fd.get('description').trim(),
      totalCost: parseFloat(fd.get('totalCost')) || 0,
      status: fd.get('status'),
      trackingNumber: fd.get('trackingNumber').trim(),
      createdAt: new Date().toISOString()
    };

    await StorageAPI.put('orders', record);
    formOrder.reset();
    modal.classList.add('hidden');
    showToast('Pedido registrado 📦');
    renderAll();
  });
}

// Renderizado de vistas
async function renderAll() {
  const items = await StorageAPI.getAll('items');
  const orders = await StorageAPI.getAll('orders');

  const ownedItems = items.filter((i) => i.status === 'owned');
  const wishItems = items.filter((i) => i.status === 'wishlist');
  const photocards = ownedItems.filter((i) => i.category === 'photocard');

  // Resumen superior
  const totalInvested = ownedItems.reduce((acc, i) => acc + i.price, 0);
  const totalWishlist = wishItems.reduce((acc, i) => acc + i.price, 0);
  const inTransitCount = orders.filter((o) => o.status !== 'received').length;

  document.getElementById('statInvested').textContent = `$${totalInvested.toFixed(2)}`;
  document.getElementById('statWishlist').textContent = `$${totalWishlist.toFixed(2)}`;
  document.getElementById('statTransit').textContent = inTransitCount;

  // Filtro Colección
  const catFilter = document.getElementById('filterCategory').value;
  const filteredOwned = catFilter === 'all' ? ownedItems : ownedItems.filter((i) => i.category === catFilter);
  renderItemGrid('collectionList', filteredOwned, false);

  // Wishlist
  renderItemGrid('wishlistList', wishItems, true);

  // Binder 3D Photocards
  renderBinder(photocards);

  // Pedidos
  const statusFilter = document.getElementById('filterOrderStatus').value;
  const filteredOrders = statusFilter === 'all' ? orders : orders.filter((o) => o.status === statusFilter);
  renderOrders(filteredOrders);
}

function renderItemGrid(containerId, list, isWishlist) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';

  if (!list.length) {
    container.innerHTML = `<p class="view-hint">No hay artículos aquí todavía.</p>`;
    return;
  }

  list.forEach((item) => {
    const imgUrl = item.imageBlob ? URL.createObjectURL(item.imageBlob) : PLACEHOLDER_IMG;
    const card = document.createElement('article');
    card.className = 'item-card';
    card.innerHTML = `
      <img class="item-thumb" src="${imgUrl}" alt="${item.name}" loading="lazy" />
      <div class="item-body">
        <span class="item-group">${item.group} · ${item.artist}</span>
        <h3 class="item-title">${item.name}</h3>
        <span class="item-sub">${item.category.toUpperCase()}</span>
        <div class="item-footer">
          <span class="item-price">$${item.price.toFixed(2)}</span>
          ${
            isWishlist
              ? `<button class="chip-action accent" data-move="${item.id}">✓ Ya lo tengo</button>`
              : `<button class="chip-action" data-del-item="${item.id}">🗑️</button>`
          }
        </div>
      </div>
    `;

    if (isWishlist) {
      card.querySelector('[data-move]').addEventListener('click', async () => {
        item.status = 'owned';
        await StorageAPI.put('items', item);
        showToast('¡Movido a tu colección! 💖');
        renderAll();
      });
    } else {
      card.querySelector('[data-del-item]').addEventListener('click', async () => {
        await StorageAPI.delete('items', item.id);
        renderAll();
      });
    }

    container.appendChild(card);
  });
}

function renderBinder(photocards) {
  const grid = document.getElementById('binderGrid');
  const groupSelect = document.getElementById('filterGroup');
  const currentGroup = groupSelect.value;

  const groups = [...new Set(photocards.map((p) => p.group))];
  groupSelect.innerHTML = `<option value="all">Todos los grupos</option>` +
    groups.map((g) => `<option value="${g}" ${g === currentGroup ? 'selected' : ''}>${g}</option>`).join('');

  const visible = currentGroup === 'all' ? photocards : photocards.filter((p) => p.group === currentGroup);
  grid.innerHTML = '';

  if (!visible.length) {
    grid.innerHTML = `<p class="view-hint" style="grid-column: 1 / -1;">Agrega tus primeras photocards con el botón +</p>`;
    return;
  }

  visible.forEach((pc) => {
    const imgUrl = pc.imageBlob ? URL.createObjectURL(pc.imageBlob) : PLACEHOLDER_IMG;
    const slot = document.createElement('div');
    slot.className = 'binder-slot';
    slot.innerHTML = `
      <img src="${imgUrl}" alt="${pc.artist}" loading="lazy" />
      <div class="binder-slot-label">${pc.artist}</div>
    `;
    slot.addEventListener('click', () => viewer3D.open(pc, imgUrl));
    grid.appendChild(slot);
  });
}

function renderOrders(orders) {
  const list = document.getElementById('ordersList');
  list.innerHTML = '';

  if (!orders.length) {
    list.innerHTML = `<p class="view-hint">No hay pedidos registrados.</p>`;
    return;
  }

  orders.forEach((order) => {
    const card = document.createElement('article');
    card.className = 'order-card';
    card.innerHTML = `
      <div class="order-top">
        <span class="order-number">${order.orderNumber} · ${order.store}</span>
        <span class="badge badge-${order.status}">${STATUS_LABELS[order.status]}</span>
      </div>
      <p class="item-title">${order.description}</p>
      <span class="item-price">Total: $${order.totalCost.toFixed(2)}</span>

      <div class="tracking-box">
        <span>Guía: <strong>${order.trackingNumber || 'Pendiente de envío'}</strong></span>
        ${
          order.trackingNumber
            ? `<button class="chip-action" data-copy="${order.trackingNumber}">Copiar</button>`
            : `<button class="chip-action accent" data-add-track="${order.id}">+ Anotar guía</button>`
        }
      </div>

      <div class="order-actions">
        ${
          order.status === 'paid_unshipped'
            ? `<button class="chip-action accent" data-next-status="in_transit">Marcar En tránsito 🚚</button>`
            : ''
        }
        ${
          order.status === 'in_transit'
            ? `<button class="chip-action accent" data-next-status="received">Marcar Recibido ✅</button>`
            : ''
        }
        <button class="chip-action" data-del-order="${order.id}">Eliminar</button>
      </div>
    `;

    // Copiar guía
    const copyBtn = card.querySelector('[data-copy]');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(order.trackingNumber);
        copyBtn.textContent = '✓ Copiado';
        setTimeout(() => (copyBtn.textContent = 'Copiar'), 1500);
      });
    }

    // Anotar guía y pasar automáticamente a En tránsito
    const trackBtn = card.querySelector('[data-add-track]');
    if (trackBtn) {
      trackBtn.addEventListener('click', async () => {
        const guide = prompt('Ingresa el número de guía del envío:');
        if (guide && guide.trim()) {
          order.trackingNumber = guide.trim();
          order.status = 'in_transit';
          await StorageAPI.put('orders', order);
          showToast('Guía guardada y pedido en tránsito 🚚');
          renderAll();
        }
      });
    }

    // Avanzar estatus
    const nextBtn = card.querySelector('[data-next-status]');
    if (nextBtn) {
      nextBtn.addEventListener('click', async () => {
        order.status = nextBtn.dataset.nextStatus;
        await StorageAPI.put('orders', order);
        showToast(`Estatus actualizado: ${STATUS_LABELS[order.status]}`);
        renderAll();
      });
    }

    // Eliminar pedido
    card.querySelector('[data-del-order]').addEventListener('click', async () => {
      await StorageAPI.delete('orders', order.id);
      renderAll();
    });

    list.appendChild(card);
  });
}

// Inicialización
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initNavigation();
  initModalAndForms();
  viewer3D = initGallery3D();

  document.getElementById('filterCategory').addEventListener('change', renderAll);
  document.getElementById('filterGroup').addEventListener('change', renderAll);
  document.getElementById('filterOrderStatus').addEventListener('change', renderAll);

  renderAll();
});
