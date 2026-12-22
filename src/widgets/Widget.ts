import { View, Layout } from "../equal-lib";
import moment from 'moment/moment.js';
import { EnvService } from "../equal-services";
import Popover from "../Popover";
import { Domain } from "../Domain";

/**
 * This singleton is used to increase speed of UUID generation by using pseudo random values,
 * plus a manual increment the last 8 hexadecimal digits.
 *
 * Notes:
 * - This implies a capacity of 4G distinct UUID in a same App.
 * - Each time the app is reloaded, all UUID are re-generated.
 */
class UuidProvider {
    private static instance: UuidProvider;
    private index: number;
    private base: string;

    private constructor() {
        this.index = 1;
        // generates a random 4 hexadecimal digits string
        let S4 = () => (((1 + Math.random()) * 0x10000) | 0).toString(16).substring(1);
        // generate a random uuid with 26 hexadecimal digits (last 8 digits are omitted)
        // 92867eb7-604f-5764-41d6-d0bd
        this.base = (S4() + S4() + "-" + S4() + "-" + S4() + "-" + S4() + "-" + S4());
    }

    public static getInstance(): UuidProvider {
        if(!UuidProvider.instance) {
            UuidProvider.instance = new UuidProvider();
        }
        return UuidProvider.instance;
    }

    public getUuid() {
        let S8 = () => (this.index++).toString(16).padStart(8, '0');
        return this.base + S8();
    }
}

export default class Widget {

    private layout: Layout;

    protected $elem: JQuery;

    protected value: any;
    protected label: string;
    protected type: string;
    protected is_first: boolean;

    protected mode: string = '';
    protected id: string = '';

    protected readonly: boolean = false;

    protected config: any;
    // meta data, if any (used for files)
    protected meta: any;

    constructor(layout: Layout, label: string, value: any, config: any) {
        this.layout = layout;

        this.is_first = false;
        this.value = value;
        this.label = label;
        this.type = config.type ?? 'string';
        this.config = config;
        // assign default mode
        this.mode = 'view';

        this.$elem = $();
        // generate a pseudo-random guid
        this.id = UuidProvider.getInstance().getUuid();
    }

    protected getLayout() {
        return this.layout;
    }

    protected getPopoverGroup(): string {
        return 'widget-popover-' + this.getId();
    }

    protected destroyPopovers() {
        Popover.destroyGroup(this.getPopoverGroup());
    }

    public getId() {
        return this.id;
    }

    public getElement() {
        return this.$elem;
    }

    public getValue() {
        return this.value;
    }

    public getLabel() {
        return this.label;
    }

    public getType() {
        return this.type;
    }

    public getMode() {
        return this.mode;
    }

    public getConfig() {
        return this.config;
    }

    public getMeta() {
        return this.meta;
    }

    /**
     * Validate the widget's current draft before saving.
     * Widgets without client-side validation are valid by default.
     */
    public validate(): string | null {
        return null;
    }

    /**
     * Flush a debounced widget change before saving.
     */
    public async flushPendingChange(): Promise<void> {
    }

    public setIsFirst(is_first: boolean) {
        this.is_first = is_first;
    }

    public setValue(value: any) {
        this.value = value;
        return this;
    }

    public setLabel(label: string) {
        this.label = label;
        return this;
    }

    public setType(type: string) {
        this.type = type;
        return this;
    }

    public setMode(mode: string) {
        this.mode = mode;
        return this;
    }

    public setReadonly(readonly: boolean) {
        this.readonly = readonly;
        return this;
    }

    public setConfig(config: any) {
        console.debug('Widget::setConfig', this.type, config);
        this.config = config;
        return this;
    }

    public setMeta(meta: any) {
        this.meta = meta;
        return this;
    }

    /**
     * Method meant to be overridden by widgets, for updating the displayed value.
     * This method is called by LayoutList for setting a widget with bulk assign.
     * @param value
     */
    public change(value:any) {
        this.setValue(value);
        return this;
    }

    /**
     * Return the text representation of the value based on Widget type.
     *
     * @return string
     */
    public toString(): string {
        return Widget.toString(this.config.type, this.value, this.config?.usage ?? null);
    }

    public destroy() {
        this.destroyPopovers();
        this.$elem.remove();
    }

    /**
     * This method is meant to be enriched by children classes (which might optionally call this parent method).
     *
     * @returns {JQuery}    Returns a JQuery object.
     */
    public render(): JQuery {
        return this.$elem
            .addClass('sb-widget')
            .attr('data-field', this.config.field)
            .attr('data-type', this.config.type)
            .attr('data-usage', this.config.usage || '');
    }

    public attach(): JQuery {
        this.$elem = $('<div/>')
            .addClass('sb-widget')
            .addClass('sb-widget-mode-' + this.mode)
            .attr('data-field', this.config.field)
            .attr('data-type', this.config.type)
            .attr('data-usage', this.config.usage || '')
            .attr('id', this.getId());
        return this.$elem;
    }

    protected applyHeading() {
        if(this.config.heading === true && this.config.layout == 'form') {
            this.$elem.addClass('title');
        }
    }

    protected isMultilang(): boolean {
        const field = this.config?.field;
        if(!field) {
            return false;
        }

        const modelField = this.getLayout()?.getView?.()?.getModelFields?.()?.[field];
        return modelField?.multilang === true;
    }

    protected applyMultilangIndicator() {
        if(!this.isMultilang()) {
            return;
        }

        if(this.config.layout === 'list') {
            return;
        }

        this.$elem
            .addClass('sb-widget-multilang')
            .css({'position': 'relative'});

        this.$elem.find('.sb-ui-text-field-input').css({'padding-right': '42px'});
        this.$elem.find('.sb-ui-text-field-label').css({'max-width': 'calc(100% - 52px)'});

        if(this.mode !== 'edit' || this.readonly || this.config.object_state === 'draft') {
            this.$elem.append(
                $('<span title="Translations">translate</span>')
                    .addClass('material-icons sb-widget-multilang-icon')
            );
            return;
        }

        const $button = $('<button type="button" tabindex="-1" title="Translations"></button>')
            .addClass('mdc-icon-button sb-widget-multilang-button')
            .append($('<span class="material-icons mdc-icon-button__icon">translate</span>'))
            .on('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                this.$elem.trigger('_translateWidget', [{
                    field: this.config.field,
                    value: this.value
                }]);
                return false;
            });

        this.$elem.append($button);
    }

    public static toString(type: string, value: any, usage?: string | null): string {
        console.debug("Widget::toString - parsing value", type, value, usage);
        switch(type) {
            case 'time':
                return Widget.formatTime(value, usage);
            case 'date':
                return Widget.formatDate(value, usage);
            case 'datetime':
                return Widget.formatDateTime(value, usage);
            case 'integer':
                return Widget.formatInteger(value, usage);
            case 'float':
                return Widget.formatFloat(value, usage);
        }
        if(value === null || value === undefined) {
            return '';
        }
        return String(value);
    }

    private static formatFloat(value: any, usage?: string | null): string {
        let result: string = '';
        let parsedValue = Number(value);
        if(value !== null && value !== undefined && !Number.isNaN(parsedValue)) {
            result = EnvService.formatNumber(parsedValue);
            if(usage) {
                if(usage.indexOf('amount/percent') >= 0 || usage.indexOf('amount/rate') >= 0) {
                    result = (parsedValue * 100).toFixed(0) + '%';
                }
                else if(usage.indexOf('amount/money') >= 0) {
                    result = EnvService.formatCurrency(parsedValue);
                }
                else if(usage.indexOf('number/real') >= 0) {
                    const match = usage.match(/number\/real:(\d+(\.\d+)?)/);
                    // by default use environment setting
                    let precision: number = -1;
                    if(match) {
                        const number_parts = match[1].split('.');
                        precision = parseInt(number_parts.length >= 2 ? number_parts[1] : number_parts[0], 10);
                    }
                    result = EnvService.formatNumber(parsedValue, precision);
                }
            }
        }
        return result;
    }

    private static formatInteger(value: any, usage?: string | null): string {
        let result: string = '';
        let parsedValue = Number(value);
        if(value !== null && value !== undefined && value !== '' && !Number.isNaN(parsedValue)) {
            result = parsedValue.toFixed(0);
        }
        return result;
    }

    private static formatDateTime(value: string | null, usage?: string | null): string {
        let result: string = '';
        if(value && value.length) {
            let date = new Date(value);
            let format = 'LLL';
            if(usage) {
                if(usage == 'datetime/short' || usage == 'date/time.short') {
                    // 06/08/23
                    format = (moment.localeData().longDateFormat('L') + ' ' + moment.localeData().longDateFormat('LT')).replace(/YYYY/g,'YY');
                }
                else if(usage == 'datetime/full' || usage == 'date/time.full') {
                    format = 'LLLL';
                }
                else if(usage == 'datetime/plain.medium' || usage == 'date/time.medium') {
                    // 06/08/2023
                    format = 'L';
                }
                else if(usage == 'time' || usage == 'time/plain') {
                    format = 'HH:mm';
                }
            }
            // convert datetime to string, according to locale and usage
            result = moment(date).format(format);
        }
        return result;
    }

    private static formatDate(value: string | null, usage?: string | null): string {
        let result: string = '';
        if(value && value.length) {
            let date = new Date(value);
            // moment 'll': en = "Jul 8, 2023"; fr = "8 juil. 2023"
            let format = 'll';
            // #todo - complete based on retrieved locale from equal (@see packages/core/i18n/.../locale.json)
            if(usage) {
                if(usage == 'date' || usage == 'date/medium' || usage == 'date/plain.medium') {
                    // 06/08/2023
                    format = 'L';
                }
                else if(usage == 'date/short' || usage == 'date/plain.short') {
                    // 06/08/23
                    format = (moment.localeData().longDateFormat('L')).replace(/YYYY/g, 'YY');
                }
                else if(usage == 'date/plain.short.day') {
                    format = 'dd ' + (moment.localeData().longDateFormat('L')).replace(/YYYY/g, 'YY');
                }
                else if(usage == 'month' || usage.indexOf('date/month') == 0) {
                    format = 'MMM YYYY';
                }
            }
            // convert datetime to string, according to locale and usage
            result = moment(date).format(format);
        }
        return result;
    }

    private static formatTime(value: any, usage?: string |null): string {
        let result = value ?? '';
        if(value) {
            if(typeof value === 'number' && Number.isFinite(value)) {
                result = String(Math.floor(value / 3600)).padStart(2, '0') + ':' +
                    String(Math.floor((value % 3600) / 60)).padStart(2, '0') + ':' +
                    String(value % 60).padStart(2, '0');
            }
            else if(value instanceof Date && !isNaN(value.getTime())) {
                // if we received a date, convert it to a string
                result = (<Date> value).toTimeString().substring(0, 5);
            }
        }
        return <string> result;
    }

    private normalizeToPx(v: any): string {
        if(v === 'auto') {
            return v;
        }
        let n = (typeof v === 'number') ? v : parseInt(v as string, 10);
        if(isNaN(n)) {
            n = 0;
        }
        return `${n}px`;
    }

    protected resolveStyles(object: any, parent: any = {}): any {
        if(!Array.isArray(this.config.styles)) {
            return this.config.styles ?? {};
        }

        let styles: any = {};
        const user = this.getLayout().getUser();
        const env = this.getLayout().getEnv();

        for(const styleSet of this.config.styles) {
            if(!styleSet || typeof styleSet !== 'object') {
                continue;
            }
            let visible = true;

            if(typeof styleSet.visible === 'boolean') {
                visible = styleSet.visible;
            }
            else if(Array.isArray(styleSet.visible)) {
                visible = new Domain(styleSet.visible).evaluate(object, user, parent, env);
            }

            if(visible) {
                styles = {...styles, ...(styleSet.apply ?? {})};
            }
        }

        return styles;
    }

    protected applyStyling($elem: any, styles: any = this.config.styles){

        // #todo - these first 2 should probably be moved to getWidgetConfig() or layout()
        if(this.config.hasOwnProperty('wrap') && this.config.wrap) {
            this.$elem.addClass('sb-string-wrap');
        }
        if(this.config.hasOwnProperty('margin') && this.config.margin) {
            $elem.css({'margin': this.config.margin});
        }


        if(styles && typeof styles === 'object' && !Array.isArray(styles)) {
            if(styles.hasOwnProperty('text_decoration') && styles.text_decoration) {
                if(styles.text_decoration === 'underline') {
                    $elem.css({'border-bottom': 'solid 1px black'});
                }
            }

            if(styles.hasOwnProperty('text_color') && styles.text_color) {
                $elem.css({'color': styles.text_color});
            }

            if(styles.hasOwnProperty('text_weight') && styles.text_weight) {
                $elem.css({'font-weight': styles.text_weight});
            }

            if(styles.hasOwnProperty('text_width') && styles.text_width) {
                $elem.css({
                        'width': this.normalizeToPx(styles.text_width),
                        'min-width': this.normalizeToPx(styles.text_width)
                    });
            }

            if(styles.hasOwnProperty('text_padding') && styles.text_padding) {
                $elem.css({'padding': styles.text_padding});
            }

            if(styles.hasOwnProperty('text_align') && styles.text_align) {
                $elem.css({'text-align': styles.text_align});

                if(styles.text_align === 'center' && !styles.hasOwnProperty('text_padding')) {
                    $elem.css({
                        'padding-left': 0,
                        'padding-right': 0
                    });
                }
            }

            if(styles.hasOwnProperty('background_color') && styles.background_color) {
                $elem.css({'background-color': styles.background_color});
            }

            if(styles.hasOwnProperty('border_radius') && styles.border_radius) {
                $elem.css({'border-radius': this.normalizeToPx(styles.border_radius)});
            }

            if(styles.hasOwnProperty('border_color') && styles.border_color) {
                $elem.css({'border-color': styles.border_color});
            }

        }

    }
}
