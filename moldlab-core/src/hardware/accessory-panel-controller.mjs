/**
 * PCP MoldLab — accessory configuration panel owned by MoldLab Core.
 * The host injects translation, persistence, scheduling and PCP's numeric slider helper.
 */
import { ACCESORIOS, GIRAN, GIRO_MAX } from '../viewer/accessory-placement.mjs';
import {
  ACCESSORY_NAME_KEYS,
  ACCESSORY_DIMENSION_DEFAULTS,
  DEFAULT_LID_HANDLE,
  LID_HANDLE_OPTIONS,
  LID_HANDLE_NAME_KEYS,
  LARGOS_BISAGRA,
  MEDIDAS_BISAGRA,
  POSICIONES_ACCESORIO,
  medidasUnion,
} from './accessory-config.mjs';

const round2 = (value) => +Number(value || 0).toFixed(2);

export class AccessoryPanelController {
  constructor({
    root,
    note = null,
    getItems,
    translate = (key) => key,
    onSave = () => {},
    onSchedule = () => {},
    onRemove = () => {},
    onAfterRender = () => {},
    putSlider = null,
    getExpandedState = null,
  } = {}) {
    if (!root || typeof root.replaceChildren !== 'function') throw new TypeError('Accessory panel root element is required.');
    if (typeof getItems !== 'function') throw new TypeError('Accessory panel requires getItems().');
    this.root = root;
    this.note = note;
    this.getItems = getItems;
    this.t = typeof translate === 'function' ? translate : (key) => key;
    this.onSave = onSave;
    this.onSchedule = onSchedule;
    this.onRemove = onRemove;
    this.onAfterRender = onAfterRender;
    this.putSlider = putSlider;
    this.expanded = getExpandedState?.() || new WeakSet();
  }

  _element(tag, className = '') {
    const element = this.root.ownerDocument.createElement(tag);
    if (className) element.className = className;
    return element;
  }

  _help(text, params = null) {
    const help = this._element('small', 'tf-acc-help');
    help.textContent = this.t(text, params || undefined);
    return help;
  }

  _selectField(select, labelKey, helpKey, helpParams = null) {
    const wrapper = this._element('div', 'tf-acc-field');
    const caption = this._element('span', 'tf-acc-caption');
    caption.textContent = this.t(labelKey);
    select.title = this.t(helpKey, helpParams || undefined);
    select.setAttribute('aria-label', caption.textContent);
    wrapper.append(caption, select, this._help(helpKey, helpParams));
    return wrapper;
  }

  _number(accessory, key, labelKey, fallback, helpKey, upperLimit, {
    min = 0, max = 100, unit = 'mm', emptyRemoves = false, afterChange = null, helpParams = null,
  } = {}) {
    const wrapper = this._element('div', 'tf-acc-field');
    const label = this._element('label', 'tf-num tf-acc-num');
    label.title = this.t(helpKey, helpParams || undefined);
    const caption = this._element('span');
    caption.textContent = this.t(labelKey);
    const input = this._element('input');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.setAttribute('aria-label', caption.textContent);
    input.dataset.min = String(min);
    input.dataset.max = String(max);
    if (unit === '°') input.dataset.paso = '1';
    input.dataset.tope = String(upperLimit ?? (fallback < 1 ? 2 : Math.max(10, fallback * 4)));
    input.value = String(accessory[key] ?? fallback).replace('.', ',');
    input.addEventListener('change', () => {
      const value = Number.parseFloat(input.value.replace(',', '.'));
      this.onSave();
      if (emptyRemoves && !(Number.isFinite(value) && value >= min)) delete accessory[key];
      else accessory[key] = Number.isFinite(value) && value >= min ? Math.min(value, max) : fallback;
      input.value = String(round2(accessory[key] ?? fallback)).replace('.', ',');
      afterChange?.();
      this.onSchedule();
    });
    const suffix = this._element('small');
    suffix.textContent = unit;
    label.append(caption, input, suffix);
    wrapper.append(label, this._help(helpKey, helpParams));
    this.putSlider?.(input);
    return wrapper;
  }

  _checkbox(accessory, labelKey, helpKey, checked, apply) {
    const wrapper = this._element('div', 'tf-acc-field');
    const label = this._element('label', 'tf-chk tf-acc-chk');
    label.title = this.t(helpKey);
    const input = this._element('input');
    input.type = 'checkbox';
    input.checked = !!checked;
    input.addEventListener('change', () => {
      this.onSave();
      apply(input.checked);
      this.render();
      this.onSchedule();
    });
    const text = this._element('span');
    text.textContent = this.t(labelKey);
    label.append(input, text);
    wrapper.append(label, this._help(helpKey));
    return wrapper;
  }

  _renderUnionMeasurements(accessory, container) {
    const dimensions = medidasUnion(accessory);
    const size = this._element('select', 'tf-acc-medida tf-acc-tamano');
    size.title = this.t('tf.e.tamano-ayuda');
    size.setAttribute('aria-label', this.t('tf.e.tamano'));
    for (const [value, key] of [['chico', 'tf.e.tamano-chico'], ['mediano', 'tf.e.tamano-mediano'], ['grande', 'tf.e.tamano-grande'], ['mano', 'tf.e.tamano-mano']]) {
      const option = this._element('option');
      option.value = value;
      option.textContent = this.t(key);
      size.append(option);
    }
    size.value = accessory.tamano === 'mano' && accessory.diametro
      ? 'mano'
      : (['chico', 'grande'].includes(accessory.tamano) ? accessory.tamano : 'mediano');
    size.addEventListener('change', () => {
      this.onSave();
      if (size.value === 'mano') {
        accessory.tamano = 'mano';
        accessory.diametro = round2(accessory.tipo === 'gancho' ? 2 * dimensions.ri : 2 * dimensions.R);
      } else {
        accessory.tamano = size.value;
        delete accessory.diametro;
      }
      this.render();
      this.onSchedule();
    });
    container.append(this._selectField(size, 'tf.e.tamano', 'tf.e.tamano-ayuda'));

    const hook = accessory.tipo === 'gancho';
    container.append(this._number(
      accessory,
      'diametro',
      'tf.e.diametro',
      round2(hook ? 2 * dimensions.ri : 2 * dimensions.R),
      hook ? 'tf.e.diametro-gancho-ayuda' : 'tf.e.diametro-ayuda',
      20,
      {
        min: 1,
        max: 60,
        emptyRemoves: true,
        afterChange: () => {
          if (accessory.diametro) accessory.tamano = 'mano';
          else if (accessory.tamano === 'mano') delete accessory.tamano;
          size.value = accessory.tamano === 'mano' ? 'mano' : (accessory.tamano || 'mediano');
        },
      },
    ));

    if (accessory.tipo === 'argolla' && accessory.forma !== 'plana') {
      container.append(this._number(accessory, 'grosor', 'tf.e.grosor-acc', ACCESSORY_DIMENSION_DEFAULTS.ringThickness,
        'tf.e.grosor-acc-ayuda', ACCESSORY_DIMENSION_DEFAULTS.maximumRingThickness,
        { min: 0.6, max: ACCESSORY_DIMENSION_DEFAULTS.maximumRingThickness }));
    }

    if (hook) {
      container.append(this._checkbox(accessory, 'tf.e.al-reves', 'tf.e.al-reves-ayuda', !!accessory.reves,
        (value) => { if (value) accessory.reves = true; else delete accessory.reves; }));
    }

    const more = this._element('details', 'tf-acc-mas');
    const summary = this._element('summary');
    summary.textContent = this.t('tf.p.mas-opciones');
    more.append(summary);
    if (hook) {
      more.append(this._number(accessory, 'cuerpo', 'tf.e.cuerpo', round2(dimensions.w), 'tf.e.cuerpo-ayuda', 8,
        { min: 0.8, max: 20, emptyRemoves: true, helpParams: { def: ACCESSORY_DIMENSION_DEFAULTS.hookBody } }));
    } else {
      more.append(this._number(accessory, 'agujero', 'tf.e.agujero', round2(2 * dimensions.ri), 'tf.e.agujero-ayuda', 15,
        { min: 0.6, max: 60, emptyRemoves: true }));
    }
    if (accessory.tipo === 'argolla') {
      more.append(this._checkbox(accessory, 'tf.e.plana-antes', 'tf.e.plana-antes-ayuda', accessory.forma === 'plana',
        (value) => { if (value) accessory.forma = 'plana'; else delete accessory.forma; }));
    }
    more.open = this.expanded.has(accessory);
    more.addEventListener('toggle', () => {
      if (more.open) this.expanded.add(accessory);
      else this.expanded.delete(accessory);
    });
    container.append(more);
  }

  render() {
    const items = this.getItems();
    const accessories = Array.isArray(items) ? items : [];
    this.root.replaceChildren();
    accessories.forEach((accessory, index) => {
      const item = this._element('li', 'tf-acc-item');
      const header = this._element('div', 'tf-acc-cabecera');
      const name = this._element('strong', 'tf-acc-nombre');
      name.textContent = ACCESSORY_NAME_KEYS[accessory.tipo]
        ? this.t(ACCESSORY_NAME_KEYS[accessory.tipo])
        : ACCESORIOS[accessory.tipo]?.nombre || accessory.tipo;
      const remove = this._element('button', 'btn contorno tf-acc-eliminar');
      remove.type = 'button';
      remove.textContent = `× ${this.t('tf.e.quitar')}`;
      remove.title = this.t('tf.e.quitar');
      remove.setAttribute('aria-label', `${this.t('tf.e.quitar')}: ${name.textContent}`);
      remove.addEventListener('click', () => this.onRemove(index));
      header.append(name, remove);

      const controls = this._element('div', 'tf-acc-controles');
      const position = this._element('select', 'tf-acc-lugar');
      position.title = this.t('tf.e.lugar-ayuda');
      position.setAttribute('aria-label', this.t('tf.e.posicion'));
      for (const [value, key] of POSICIONES_ACCESORIO) {
        const option = this._element('option');
        option.value = value;
        option.textContent = this.t(key);
        position.append(option);
      }
      position.value = Number.isFinite(accessory.dir) ? String(accessory.dir) : '';
      position.addEventListener('change', () => {
        this.onSave();
        if (position.value === '') delete accessory.dir;
        else accessory.dir = Number(position.value);
        accessory.manualPlacement = true;
        this.onSchedule();
      });

      if (accessory.tipo === 'cuello') {
        const handle = this._element('select', 'tf-acc-medida tf-acc-asa');
        handle.title = this.t('tf.e.asa-ayuda');
        handle.setAttribute('aria-label', this.t('tf.e.asa'));
        for (const value of LID_HANDLE_OPTIONS) {
          const option = this._element('option');
          option.value = value;
          option.textContent = this.t(LID_HANDLE_NAME_KEYS[value]);
          handle.append(option);
        }
        handle.value = accessory.asa || DEFAULT_LID_HANDLE;
        handle.addEventListener('change', () => {
          this.onSave();
          accessory.asa = handle.value;
          this.onSchedule();
        });
        controls.append(this._selectField(handle, 'tf.e.asa', 'tf.e.asa-ayuda'));
      }

      if (accessory.tipo === 'bisagra') {
        const pin = this._element('select', 'tf-acc-medida');
        pin.title = this.t('tf.e.bisagra-medida-ayuda');
        pin.setAttribute('aria-label', this.t('tf.e.bisagra-medida'));
        for (const [value, label] of MEDIDAS_BISAGRA) {
          const option = this._element('option');
          option.value = String(value);
          option.textContent = label;
          pin.append(option);
        }
        pin.value = String(accessory.pasador || 2);
        pin.addEventListener('change', () => {
          this.onSave();
          accessory.pasador = Number(pin.value);
          this.onSchedule();
        });
        controls.append(this._selectField(pin, 'tf.e.bisagra-medida', 'tf.e.bisagra-medida-ayuda'));

        const length = this._element('select', 'tf-acc-medida tf-acc-largo');
        length.title = this.t('tf.e.nudillo-ayuda');
        length.setAttribute('aria-label', this.t('tf.e.nudillo'));
        for (const value of LARGOS_BISAGRA) {
          const option = this._element('option');
          option.value = String(value);
          option.textContent = `${value} mm`;
          length.append(option);
        }
        length.value = String(accessory.largo || 10);
        length.addEventListener('change', () => {
          this.onSave();
          accessory.largo = Number(length.value);
          this.onSchedule();
        });
        controls.append(this._selectField(length, 'tf.e.nudillo', 'tf.e.nudillo-ayuda'));
        controls.append(this._number(accessory, 'separacion', 'tf.e.separacion', ACCESSORY_DIMENSION_DEFAULTS.hingeSeparation, 'tf.e.separacion-ayuda'));
        controls.append(this._number(accessory, 'entre', 'tf.e.entre', ACCESSORY_DIMENSION_DEFAULTS.hingeGap, 'tf.e.entre-ayuda'));
      }

      if (['argolla', 'arito', 'gancho'].includes(accessory.tipo)) this._renderUnionMeasurements(accessory, controls);
      if (['cuello', 'rosca', 'argolla', 'arito', 'gancho'].includes(accessory.tipo)) {
        controls.append(this._number(accessory, 'afuera', 'tf.e.mas-afuera', 0, 'tf.e.mas-afuera-ayuda', 10));
      }
      if (accessory.tipo === 'saliente') controls.append(this._number(accessory, 'sale', 'tf.e.cuanto-sale', 3, 'tf.e.cuanto-sale-ayuda'));
      if (GIRAN.has(accessory.tipo)) {
        controls.append(this._number(accessory, 'giro', 'tf.e.giro', 0, 'tf.e.giro-ayuda', GIRO_MAX,
          { min: -GIRO_MAX, max: GIRO_MAX, unit: '°', helpParams: { max: GIRO_MAX } }));
      }
      controls.append(this._number(accessory, 'desnivelMm', 'tf.e.altura-accesorio', 0,
        'tf.e.altura-accesorio-ayuda', 30, { min: -30, max: 30 }));
      controls.append(this._selectField(position, 'tf.e.posicion', 'tf.e.lugar-ayuda'));
      item.append(header, controls);
      this.root.append(item);
    });
    if (this.note) {
      this.note.hidden = accessories.length === 0;
      if (accessories.length) this.note.textContent = this.t('Herrajes configurados: {count}').replace('{count}', String(accessories.length));
      else this.note.textContent = this.t('No hay herrajes añadidos.');
    }
    this.onAfterRender(accessories);
    return accessories.length;
  }
}
