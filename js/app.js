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
let editingItem = null;
let editingOrder = null;
let openItemEditorFn = null;
let openOrderEditorFn = null;

function createId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
}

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

// Modal y Formularios (Crear y Editar)
function initModalAndForms() {
  const modal = document.getElementById('modalForm');
  const modalTitle = document.getElementById('modalFormTitle');
  const typeSelector = document.getElementById('modalTypeSelector');
  const formItem = document.getElementById('formItem');
  const formOrder = document.getElementById('formOrder');
  const segBtns = document.querySelectorAll('.seg-btn');
  const catSelect = document.getElementById('itemCategorySelect');
  const pcExtra = document.getElementById('photocardExtraFields');
  const itemPhotoLabel = document.getElementById('itemPhotoLabel');
  const submitItemBtn = document.getElementById('submitItemBtn');
  const submitOrderBtn = document.getElementById('submitOrderBtn');

  function switchFormTab(type) {
    segBtns.forEach((b) => b.classList.toggle('active', b.dataset.formType === type));
    const isItem = type === 'item';
    formItem.classList.toggle('hidden', !isItem);
    formOrder.classList.toggle('hidden', isItem);
  }

  function resetModalState() {
    editingItem = null;
    editingOrder = null;
    formItem.reset();
    formOrder.reset();
    pcExtra.classList.remove('hidden');
    typeSelector.classList.remove('hidden');
    modalTitle.textContent = 'Nuevo Registro';
    submitItemBtn.textContent = 'Guardar en Binder';
    submitOrderBtn.textContent = 'Registrar Pedido';
    itemPhotoLabel.textContent = '📸 Subir foto (se optimiza automáticamente)';
    switchFormTab('item');
  }

  function closeModal() {
    modal.classList.add('hidden');
    resetModalState();
  }

  document.getElementById('fabAdd').addEventListener('click', () => {
    resetModalState();
    modal.classList.remove('hidden');
  });

  document.getElementById('closeModalForm').addEventListener('click', closeModal);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  segBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (editingItem || editingOrder) return;
      switchFormTab(btn.dataset.formType);
    });
  });

  catSelect.addEventListener('change', () => {
    pcExtra.classList.toggle('hidden', catSelect.value !== 'photocard');
  });

  openItemEditorFn = (item) => {
    resetModalState();
    editingItem = item;
    modalTitle.textContent = 'Editar Artículo';
    submitItemBtn.textContent = 'Actualizar Artículo';
    typeSelector.classList.add('hidden');
    switchFormTab('item');

    formItem.elements.status.value = item.status || 'owned';
    formItem.elements.category.value = item.category || 'photocard';
    formItem.elements.group.value = item.group || '';
    formItem.elements.artist.value = item.artist || '';
    formItem.elements.price.value = item.price ?? 0;
    formItem.elements.name.value = item.name || '';
    formItem.elements.finish.value = item.finish || 'holo';
    pcExtra.classList.toggle('hidden', formItem.elements.category.value !== 'photocard');
    itemPhotoLabel.textContent = item.imageBlob
      ? '📸 Cambiar foto (opcional, conserva la actual si no eliges otra)'
      : '📸 Subir foto (se optimiza automáticamente)';

    modal.classList.remove('hidden');
  };

  openOrderEditorFn = (order) => {
    resetModalState();
    editingOrder = order;
    modalTitle.textContent = 'Editar Pedido';
    submitOrderBtn.textContent = 'Actualizar Pedido';
    typeSelector.classList.add('hidden');
    switchFormTab('order');

    formOrder.elements.orderNumber.value = order.orderNumber || '';
    formOrder.elements.store.value = order.store || '';
    formOrder.elements.description.value = order.description || '';
    formOrder.elements.totalCost.value = order.totalCost ?? 0;
    formOrder.elements.status.value = order.status || 'paid_unshipped';
    formOrder.elements.trackingNumber.value = order.trackingNumber || '';

    modal.classList.remove('hidden');
  };

  // Guardar o Actualizar Ítem (Colección o Wishlist)
  formItem.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(formItem);
    const photoFile = fd.get('photo');
    const hasNewPhoto = photoFile && photoFile.size > 0;
    const compressedBlob = hasNewPhoto ? await compressImage(photoFile) : null;

    const record = {
      id: editingItem ? editingItem.id : createId(),
      status: fd.get('status'),
      category: fd.get('category'),
      group: fd.get('group').trim(),
      artist: fd.get('artist').trim(),
      name: fd.get('name').trim(),
      price: parseFloat(fd.get('price')) || 0,
      finish: fd.get('finish') || 'normal',
      imageBlob: hasNewPhoto ? compressedBlob : (editingItem ? editingItem.imageBlob : null),
      createdAt: editingItem ? editingItem.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const wasEditing = Boolean(editingItem);
    await StorageAPI.put('items', record);
    closeModal();
    showToast(wasEditing ? 'Artículo actualizado ✨' : 'Guardado en tu Binder ✨');
    await renderAll();
  });

  // Guardar o Actualizar Pedido
  formOrder.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(formOrder);
    const record = {
      id: editingOrder ? editingOrder.id : createId(),
      orderNumber: fd.get('orderNumber').trim(),
      store: fd.get('store').trim(),
      description: fd.get('description').trim(),
      totalCost: parseFloat(fd.get('totalCost')) || 0,
      status: fd.get('status'),
      trackingNumber: fd.get('trackingNumber').trim(),
      createdAt: editingOrder ? editingOrder.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const wasEditing = Boolean(editingOrder);
    await StorageAPI.put('orders', record);
    closeModal();
    showToast(wasEditing ? 'Pedido actualizado 📦' : 'Pedido registrado 📦');
    await renderAll();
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
  const totalInvested = ownedItems.reduce((acc, i) => acc + (Number(i.price) || 0), 0);
  const totalWishlist = wishItems.reduce((acc, i) => acc + (Number(i.price) || 0), 0);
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
          <span class="item-price">$${(Number(item.price) || 0).toFixed(2)}</span>
          <div class="card-actions">
            <button class="chip-action" data-edit-item="${item.id}" title="Editar">✏️ Editar</button>
            ${
              isWishlist
                ? `<button class="chip-action accent" data-move="${item.id}">✓ Ya lo tengo</button>`
                : `<button class="chip-action" data-del-item="${item.id}" title="Eliminar">🗑️</button>`
            }
          </div>
        </div>
      </div>
    `;

    card.querySelector('[data-edit-item]').addEventListener('click', () => {
      openItemEditorFn?.(item);
    });

    if (isWishlist) {
      card.querySelector('[data-move]').addEventListener('click', async () => {
        item.status = 'owned';
        item.updatedAt = new Date().toISOString();
        await StorageAPI.put('items', item);
        showToast('¡Movido a tu colección! 💖');
        await renderAll();
      });
    } else {
      card.querySelector('[data-del-item]').addEventListener('click', async () => {
        await StorageAPI.delete('items', item.id);
        await renderAll();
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
      <span class="item-price">Total: $${(Number(order.totalCost) || 0).toFixed(2)}</span>

      <div class="tracking-box">
        <span>Guía: <strong>${order.trackingNumber || 'Pendiente de envío'}</strong></span>
        ${
          order.trackingNumber
            ? `<button class="chip-action" data-copy="${order.trackingNumber}">Copiar</button>`
            : `<button class="chip-action accent" data-add-track="${order.id}">+ Anotar guía</button>`
        }
      </div>

      <div class="order-actions">
        <button class="chip-action" data-edit-order="${order.id}">✏️ Editar</button>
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

    card.querySelector('[data-edit-order]').addEventListener('click', () => {
      openOrderEditorFn?.(order);
    });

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
          order.updatedAt = new Date().toISOString();
          await StorageAPI.put('orders', order);
          showToast('Guía guardada y pedido en tránsito 🚚');
          await renderAll();
        }
      });
    }

    // Avanzar estatus
    const nextBtn = card.querySelector('[data-next-status]');
    if (nextBtn) {
      nextBtn.addEventListener('click', async () => {
        order.status = nextBtn.dataset.nextStatus;
        order.updatedAt = new Date().toISOString();
        await StorageAPI.put('orders', order);
        showToast(`Estatus actualizado: ${STATUS_LABELS[order.status]}`);
        await renderAll();
      });
    }

    // Eliminar pedido
    card.querySelector('[data-del-order]').addEventListener('click', async () => {
      await StorageAPI.delete('orders', order.id);
      await renderAll();
    });

    list.appendChild(card);
  });
}

// Registro de Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('SW no registrado:', err);
    });
  });
}

// Inicialización
document.addEventListener('DOMContentLoaded', async () => {
  initTheme();
  initNavigation();
  initModalAndForms();
  viewer3D = initGallery3D();

  document.getElementById('filterCategory').addEventListener('change', renderAll);
  document.getElementById('filterGroup').addEventListener('change', renderAll);
  document.getElementById('filterOrderStatus').addEventListener('change', renderAll);

  try {
    await renderAll();
  } catch (err) {
    console.error('Error al cargar datos iniciales:', err);
  }
});
