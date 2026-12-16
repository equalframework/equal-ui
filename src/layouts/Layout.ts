import { $ } from "../jquery-lib";
import moment from 'moment/moment.js';
import { Widget, WidgetFactory } from "../equal-widgets";
import { UIHelper } from '../material-lib';
import { TranslationService, ApiService, EnvService } from "../equal-services";

import { LayoutList } from "./LayoutList";

import { Domain, Clause, Condition, Reference } from "../Domain";
import View from "../View";

import { saveAs } from 'file-saver';

/*
    There are two main branches of Layouts depending on what is to be displayed:
        - 1 single object : Form
        - several objects : List (grid, cards, graph)

    Forms can be displayed in two modes : 'view' or 'edit'
    Lists can be editable on a Cell basis (using Widgets)
*/

export interface LayoutInterface {
    init(): any;
    refresh(full: boolean): any;
    loading(loading: boolean): any;
    // #todo - add other public methods
}

export class Layout implements LayoutInterface{

    protected uuid: string;
    protected view: View;             // parent view the layout belongs to

    protected $layout: any;

    protected model_widgets: any;


    /**
     *
     * @param view  View    Parent View object
     */
    constructor(view:View) {
        this.uuid = UIHelper.getUuid();
        this.view = view;
        this.$layout = $('<div />').addClass('sb-layout');
        this.model_widgets = {};
        this.view.$layoutContainer.append(this.$layout);
    }

    /*
        Methods from interface, meant to be overloaded in inherited classes
    */
    public async init() {}

    public async refresh(full: boolean = false) {}

    public loading(loading:boolean) {}

    public setDragAndDropEnabled(enabled: boolean) {}

    /*
        Common methods meant to be overloaded in inherited classes
    */
    protected layout() {}

    protected async feed(objects: any) {}

    protected getOnchangeValues(object: any) {
        return this.view.getModel().export(object, object, 'onchange');
    }

    public getUuid() {
        return this.uuid;
    }

    public getView() {
        return this.view;
    }

    public getEntity() {
        return this.view.getEntity();
    }

    public getEnv() {
        return this.view.getEnv();
    }

    public getUser() {
        return this.view.getUser();
    }

    public getContainer() {
        return this.$layout;
    }

    public destroy() {
        if(!this.model_widgets) {
            return;
        }
        for(let object_id in this.model_widgets) {
            const widgets = this.model_widgets[object_id];
            if(!widgets) {
                continue;
            }
            for(let field in widgets) {
                const widget = widgets[field];
                if(widget && typeof widget.destroy === 'function') {
                    widget.destroy();
                }
            }
        }
    }

    public prependObject(object: any, actions: any[] = []) {
    }

    /**
     * Relay Context opening requests to parent View.
     *
     * @param config
     */
    public async openContext(config: any) {
        console.debug("Layout::openContext", config);
        await this.view.openContext(config);
    }

    public async openContextInNewTab(config: any) {
        console.debug("Layout::openContextInNewTab", config);
        const url = new URL(window.location.href);
        const usesHashRouting = /^#\//.test(url.hash);
        if(usesHashRouting) {
            // example: /app/#/?context=...
            url.hash = `/?${new URLSearchParams({context: JSON.stringify(config)})}`;
        }
        else {
            // example: /app/current-route?context=...
            url.searchParams.set('context', JSON.stringify(config));
            url.hash = '';
        }
        window.open(url.toString(), '_blank', 'noopener');
    }

    /**
     * Browse Layout for checking if required fields have a value set.
     * This method applies only to edit mode and stops after the first found missing value.
     *
     * @returns boolean
     */
    public checkRequiredFields(): boolean {
        if(this.view.getMode() == 'edit') {
            let msg = TranslationService.instant('SB_ERROR_MISSING_MANDATORY');
            for(let object_id in this.model_widgets) {
                let widgets = this.model_widgets[object_id];
                for(let field in widgets) {
                    let widget = widgets[field];
                    let config = widget.getConfig();
                    if(config.hasOwnProperty('required') && config.required) {
                        let value = widget.getValue();

                        let missing = value === null || typeof value === 'undefined';

                        if(config.type == 'many2one') {
                            // Prefer the widget value, which reflects the current selection.
                            // Fall back to object_id for widgets initialized from an existing object.
                            let relation_id = config.object_id;
                            if(value !== null && typeof value === 'object' && value.hasOwnProperty('id')) {
                                relation_id = value.id;
                            }

                            const normalized_id = typeof relation_id === 'string' ? relation_id.trim() : relation_id;
                            const numeric_id = Number(normalized_id);
                            missing = normalized_id === null
                                || typeof normalized_id === 'undefined'
                                || normalized_id === ''
                                || !Number.isFinite(numeric_id)
                                || numeric_id <= 0;
                        }
                        else if(typeof value === 'string' || Array.isArray(value)) {
                            missing = value.length === 0;
                        }

                        if(missing) {
                            console.warn('missing required value for field ' + field);
                            this.markFieldAsInvalid(parseInt(object_id), field, msg);
                            return false;
                        }
                    }
                }
            }
        }
        return true;
    }

    /**
     * Validate widget drafts and flush debounced changes before saving.
     */
    public async validateFields(): Promise<boolean> {
        if(!this.checkRequiredFields()) {
            return false;
        }

        const widgets: Array<{objectId: number, field: string, widget: Widget}> = [];
        for(const object_id in this.model_widgets) {
            for(const field in this.model_widgets[object_id]) {
                widgets.push({
                    objectId: parseInt(object_id, 10),
                    field,
                    widget: this.model_widgets[object_id][field]
                });
            }
        }

        for(const item of widgets) {
            const error = item.widget.validate();
            if(error) {
                this.markFieldAsInvalid(item.objectId, item.field, error);
                return false;
            }
        }

        for(const item of widgets) {
            await item.widget.flushPendingChange();
        }

        return true;
    }

    /**
     * Find elements owned by a widget without crossing into a nested view.
     *
     * Relational widgets can embed a complete view, including controls such as
     * the pagination select. Validation state from the parent widget must not
     * be propagated to those controls.
     */
    private findWidgetElements($widget: JQuery, selector: string): JQuery {
        const owner_view = $widget.closest('.sb-view')[0];

        return $widget
            .filter(selector)
            .add($widget.find(selector))
            .filter((index: number, element: HTMLElement) => {
                return $(element).closest('.sb-view')[0] === owner_view;
            });
    }

    /**
     *
     * @param field
     * @param message
     */
    public markFieldAsInvalid(object_id: number, field: string, message: string) {
        console.debug('Layout::markFieldAsInvalid', object_id, field);
        if(this.view.getType() == 'form') {
            // by convention, form widgets are stored in first index
            object_id = 0;
        }
        if( this.model_widgets.hasOwnProperty(object_id) && this.model_widgets[object_id].hasOwnProperty(field) ) {
            let widget = this.model_widgets[object_id][field];
            let $elem = this.$layout.find('#' + widget.getId());
            let $controls = this.findWidgetElements($elem, '.mdc-text-field, .mdc-select');
            let $inputs = this.findWidgetElements($elem, 'input, textarea, select');
            let $helpers = this.findWidgetElements($elem, '.mdc-text-field-helper-text');

            $elem.addClass('sb-widget--invalid mdc-text-field--invalid');
            $controls.filter('.mdc-text-field').addClass('mdc-text-field--invalid');
            $controls.filter('.mdc-select').addClass('mdc-select--invalid');
            $inputs.attr('aria-invalid', 'true');
            $helpers
                .addClass('mdc-text-field-helper-text--persistent mdc-text-field-helper-text--validation-msg')
                .text(message)
                .attr('title', message)
                .attr('aria-hidden', 'false');
        }
    }

    public clearFieldMark(object_id: number, field: string) {
        if(this.view.getType() == 'form') {
            object_id = 0;
        }
        if(!this.model_widgets.hasOwnProperty(object_id) || !this.model_widgets[object_id].hasOwnProperty(field)) {
            return;
        }

        const widget = this.model_widgets[object_id][field];
        const $elem = this.$layout.find('#' + widget.getId());
        const $controls = this.findWidgetElements($elem, '.mdc-text-field, .mdc-select');
        const $inputs = this.findWidgetElements($elem, 'input, textarea, select');
        const $helpers = this.findWidgetElements($elem, '.mdc-text-field-helper-text');
        const description = widget.getConfig()?.description ?? '';

        $elem.removeClass('sb-widget--invalid mdc-text-field--invalid');
        $controls.filter('.mdc-text-field').removeClass('mdc-text-field--invalid');
        $controls.filter('.mdc-select').removeClass('mdc-select--invalid');
        $inputs.removeAttr('aria-invalid');
        $helpers
            .removeClass('mdc-text-field-helper-text--persistent mdc-text-field-helper-text--validation-msg')
            .text(description)
            .attr('title', description)
            .attr('aria-hidden', 'true');
    }

    protected clearFieldError(object_id: number, field: string) {
        if(this.view.getModel().getFieldErrors(object_id, field) !== null) {
            this.view.getModel().clearFieldErrors(object_id, field);
            this.clearFieldMark(object_id, field);
        }
    }

    /**
     * Update field errors returned by model_onchange.
     * A direct value clears the field error; a descriptor only changes it when it has an `errors` property.
     */
    protected updateFieldErrorsFromOnchange(object_id: number, result: any) {
        if(!result || typeof result !== 'object') {
            return;
        }

        for(const field of Object.keys(result)) {
            const descriptor = result[field];
            if(descriptor && typeof descriptor === 'object' && !Array.isArray(descriptor) && descriptor.hasOwnProperty('errors')) {
                this.view.getModel().setFieldErrors(object_id, field, descriptor.errors);
            }
            else if(!this.isOnchangeFieldDescriptor(descriptor, this.view.getModel().getFinalType(field))) {
                this.clearFieldError(object_id, field);
            }
        }
    }

    /**
     * Many2one onchange values are objects too (`{id, name}`), so object-ness alone
     * cannot distinguish a value from a field descriptor.
     */
    protected isOnchangeFieldDescriptor(value: any, field_type: string | null): boolean {
        if(!value || typeof value !== 'object' || Array.isArray(value)) {
            return false;
        }
        if(field_type !== 'many2one') {
            return true;
        }

        const descriptor_properties = [
            'value', 'domain', 'selection', 'visible', 'readonly', 'required', 'errors'
        ];
        if(descriptor_properties.some(property => value.hasOwnProperty(property))) {
            return true;
        }

        return !value.hasOwnProperty('id') && !value.hasOwnProperty('name');
    }

    private getFieldErrorMessage(field: string, errors: any): string {
        let error_id = '';
        let message: any = errors;

        if(Array.isArray(errors)) {
            message = errors[0] ?? '';
        }
        else if(errors && typeof errors === 'object') {
            error_id = String(Object.keys(errors)[0] ?? '');
            message = error_id ? errors[error_id] : '';
        }

        if(message && typeof message === 'object') {
            if(Array.isArray(message)) {
                message = message[0] ?? '';
            }
            else {
                message = Object.keys(message)[0] ?? '';
            }
        }

        message = String(message ?? error_id);
        const translation = this.view.getTranslation();
        let translated = TranslationService.resolve(translation, 'error', [], field, message, error_id || message);
        if(translated === message.replace(/_/g, ' ') && error_id) {
            const translation_id = 'SB_ERROR_' + error_id.toUpperCase();
            const generic_translation = TranslationService.instant(translation_id);
            if(generic_translation !== translation_id) {
                translated = generic_translation;
            }
        }
        return translated || message || error_id;
    }

    /**
     * Reconcile DOM validation marks with the error state held by Model.
     * When no id is given, all currently rendered objects are refreshed.
     */
    public refreshFieldMarks(object_id?: number) {
        if(this.view.getType() === 'form') {
            const error_object_id = typeof object_id === 'undefined'
                ? this.view.getActiveObjectId()
                : object_id;
            const widgets = this.model_widgets[0];

            if(!widgets) {
                return;
            }

            for(const field of Object.keys(widgets)) {
                const errors = this.view.getModel().getFieldErrors(error_object_id, field);
                if(errors === null) {
                    this.clearFieldMark(0, field);
                }
                else {
                    this.markFieldAsInvalid(0, field, this.getFieldErrorMessage(field, errors));
                }
            }
            return;
        }

        const object_ids = typeof object_id === 'undefined'
            ? Object.keys(this.model_widgets)
            : [String(object_id)];

        for(const model_widget_id of object_ids) {
            const widget_id = String(model_widget_id);
            const widgets = this.model_widgets[widget_id];

            if(!widgets) {
                continue;
            }

            for(const field of Object.keys(widgets)) {
                const errors = this.view.getModel().getFieldErrors(model_widget_id, field);
                if(errors === null) {
                    this.clearFieldMark(parseInt(String(widget_id), 10), field);
                }
                else {
                    this.markFieldAsInvalid(parseInt(String(widget_id), 10), field, this.getFieldErrorMessage(field, errors));
                }
            }
        }
    }

    public updateFieldValue(object_id: number, field: string, value: any) {
        console.debug('Layout::updateFieldValue', object_id, field, value);
        let model_fields = this.view.getModelFields();

        if(!model_fields || !model_fields.hasOwnProperty(field)) {
            return null;
        }

        let type: string | null = this.view.getModel().getFinalType(field);

        if(type && ['one2many', 'many2one', 'many2many'].indexOf(type) > -1) {
            // by convention, `name` subfield is always loaded for relational fields
            if(type == 'many2one') {
                value = value['name'];
            }
            else {
                // #todo : this method should use the same logic as the feed* methods.
            }
        }

        if(this.model_widgets[object_id][field]) {
            this.model_widgets[object_id][field].setValue(value);
        }
    }

    public getSelected() {
        var selection = <any>[];
        let $tbody = this.$layout.find("tbody");
        $tbody.find("input:checked").each( (i:number, elem:any) => {
            let id = $(elem).attr('data-id');
            if(id != undefined) {
                selection.push( parseInt(<string>id, 10) );
            }
        });
        return selection;
    }

    public setSelection(selection: Array<any>) {
        console.debug('Layout::setSelection', selection);
        let $tbody = this.$layout.find("tbody");

        $tbody.find('input[type="checkbox"]').each( (i:number, elem:any) => {
            let data:any = $(elem).attr('data-id');
            if(data != undefined) {
                let id = parseInt(<string> data, 10);
                let $elem = $(elem);
                if(selection.indexOf(id) >= 0) {
                    $elem.prop('checked', true);
                    $elem.trigger('change');
                }
                else {
                    $elem.prop('checked', false);
                    $elem.trigger('change');
                }
            }
        });
    }

    public addToSelection(selection: Array<any>) {
        console.debug('Layout::addToSelection', selection);
        let $tbody = this.$layout.find("tbody");

        $tbody.find('input[type="checkbox"]').each( (i:number, elem:any) => {
            let data:any = $(elem).attr('data-id');
            if(data != undefined) {
                let id = parseInt(<string> data, 10);
                let $elem = $(elem);
                if(selection.indexOf(id) >= 0) {
                    $elem.prop('checked', true);
                    $elem.trigger('change');
                }
            }
        });
        this.$layout.find('thead').find('th:first-child').find('input').trigger('refresh');
        setTimeout( () => this.view.onchangeSelection(this.getSelected()) );
    }

    public removeFromSelection(selection: Array<any>) {
        console.debug('Layout::removeFromSelection', selection);
        let $tbody = this.$layout.find("tbody");

        $tbody.find('input[type="checkbox"]').each( (i:number, elem:any) => {
            let data:any = $(elem).attr('data-id');
            if(data != undefined) {
                let id = parseInt(<string> data, 10);
                let $elem = $(elem);
                if(selection.indexOf(id) >= 0) {
                    $elem.prop('checked', false);
                    $elem.trigger('change');
                }
            }
        });
        this.$layout.find('thead').find('th:first-child').find('input').trigger('refresh');
        setTimeout( () => this.view.onchangeSelection(this.getSelected()) );
    }

    public getSelectedSections() {
        let selectedSections:any = {};
        this.$layout.find('.sb-view-form-group').each( (i:number, group: any) => {
            $(group).find('.sb-view-form-sections-tabbar').find('.sb-view-form-section-tab').each( (j:number, tab) => {
                if($(tab).hasClass('mdc-tab--active')) {
                    selectedSections[i] = j;
                }
            });
        });
        return selectedSections;
    }

    protected async decorateRouteButton($button: JQuery, route: any, object: any = {}) {
        $button.on('click', async (event: any) => {
            event.stopPropagation();
            let target_id: any = 0;
            if(route.hasOwnProperty('context')) {
                let context: any = {...route.context};
                if(context.hasOwnProperty('domain') && Array.isArray(context.domain)) {
                    let domain = new Domain(context.domain);
                    context.domain = domain.parse(object, this.getView().getUser(), {}, this.getEnv()).toArray();
                }
                else if(object.hasOwnProperty('id')) {
                    context.domain = ['id', '=', object.id];
                }
                if(context.hasOwnProperty('display_mode') && context.display_mode === 'popup') {
                    const eq = this.getView().getContext().getFrame().getEventListener();
                    eq.popup(context);
                }
                else {
                    this.getView().openContext(context);
                }
            }
        });
    }

    protected async decorateActionButton($button: JQuery, action: any, object: any = {}) {
        $button.on('click', async (event: any) => {
            event.stopPropagation();
            let $disable_overlay = this.view.getContainer().find('.sb-view-header-actions .disable-overlay');

            if(action.hasOwnProperty('callback')) {
                if( ({}).toString.call(action.callback) === '[object Function]' ) {
                    // #memo action can lead to object edition - changes are applied only after widgets lose focus, so we need a delay
                    setTimeout( () => action.callback(object), 100);
                }
                return;
            }

            // a) reference to a dedicated component is present
            if(action.hasOwnProperty('component')) {
                let data = {...action.component?.data};

                let $action_button = $button;
                if($button.prop('nodeName') != 'BUTTON') {
                    $action_button = $button.closest('.mdc-menu-surface--anchor').find('.mdc-button');
                }
                $disable_overlay.show();
                $action_button.addClass('mdc-button--spinner');

                // inject data & interpolate with object if provided
                Object.keys(data).forEach((key) => {
                    const val = data[key];
                    if(typeof val === 'string' && val.includes('object.')) {
                        // Replace the value with the direct reference if it's "object.x", otherwise keep the original value
                        const objectFieldMatch = /^object\.([a-zA-Z0-9_]+)$/.exec(val);
                        if(objectFieldMatch) {
                            const field = objectFieldMatch[1];
                            const target = (object && object.hasOwnProperty(field)) ? object[field] : null;
                            if(target && typeof target === 'object' && target.hasOwnProperty('id')) {
                                data[key] = target.id;
                            }
                            else if(target !== null && target !== undefined) {
                                data[key] = target;
                            }
                            else {
                                data[key] = val;
                            }
                        }
                    }
                });

                const handleError = async (error: any) => {
                    console.debug('call to component returned cancel (or error)', error);
                    $action_button.removeClass('mdc-button--spinner');
                    setTimeout( () => $disable_overlay.hide(), 1000);
                };

                const handleSuccess = async (data: any) => {
                    console.log('call to component returned success', data);
                    // refresh whole parent context
                    if(data?.refresh_context) {
                        console.debug('refreshing parent context');
                        let parentView: View = this.view.getContext().getView();
                        await parentView.onchangeView();
                    }
                    // refresh parent view (might be a widget)
                    else if(data?.refresh) {
                        console.debug('refreshing parent view');
                        await this.view.onchangeView();
                    }
                    $action_button.removeClass('mdc-button--spinner');
                    setTimeout( () => $disable_overlay.hide(), 1000);
                };

                // dispatcher event (can be intercepted by App)
                window.dispatchEvent(
                    new CustomEvent('equal-ui:open-component', {
                        detail: {
                            component: action.component.name,
                            data: data,
                            onSuccess: (res: any) => handleSuccess(res),
                            onError: (err: any) => handleError(err)
                        }
                    })
                );
            }
            // b) invoke controller referenced in action
            else if(action.hasOwnProperty('controller')) {
                try {
                    let resulting_params: any = {};
                    let missing_params: any = {};
                    let user = this.view.getUser();
                    let parent: any = {};

                    // 1) pre-feed with params from the action, if any

                    if(!action.hasOwnProperty('params')) {
                        action['params'] = {};
                    }

                    // inject params of current view as (sub) params
                    action.params['params'] = this.getView().getParams();

                    // by convention, add current object id as reference
                    if(object.hasOwnProperty('id') && !action.params.hasOwnProperty('id')) {
                        action.params['id'] = 'object.id';
                    }
                    // if there is no `id`, add the domain of the current view, if any
                    else {
                        action.params['domain'] = JSON.stringify(this.view.getDomain());
                    }

                    // if view is a widget, add parent object reference
                    if(this.view.getContext().getView() != this.view) {
                        let parentView: View = this.view.getContext().getView();
                        let parent_objects = await parentView.getModel().get();
                        parent = parent_objects[0];
                    }

                    for(let param of Object.keys(action.params)) {
                        let ref = new Reference(action.params[param]);
                        resulting_params[param] = ref.parse(object, user);
                    }

                    // 2) retrieve announcement from the target action controller
                    const result = await ApiService.fetch("/", {do: action.controller, announce: true, ...resulting_params});
                    let params: any = {};
                    let dialog_params: any = {};
                    let response_descr: any = {};
                    let description: string = '';

                    if(result.hasOwnProperty('announcement')) {
                        if(result.announcement.hasOwnProperty('params')) {
                            params = result.announcement.params;
                        }
                        for(let param of Object.keys(params)) {
                            if(Object.keys(resulting_params).indexOf(param) < 0) {
                                if(params[param].hasOwnProperty('visible') && params[param].visible === false) {
                                    continue;
                                }
                                dialog_params[param] = params[param];
                                if(params[param].hasOwnProperty('required') && params[param].required) {
                                    missing_params[param] = params[param];
                                }
                                else if(action.hasOwnProperty('confirm') && action.confirm) {
                                    missing_params[param] = params[param];
                                }
                            }
                        }
                        if(result.announcement.hasOwnProperty('response')) {
                            response_descr = result.announcement.response;
                        }
                        if(result.announcement.hasOwnProperty('description')) {
                            description = result.announcement.description;
                        }
                    }

                    // 3) retrieve translation related to action, if any
                    let translation = await ApiService.getTranslation(action.controller.replaceAll('_', '\\'));

                    // check presence of description and fallback to controller description
                    if(action.hasOwnProperty('description')) {
                        description = action.description;
                    }

                    let translated_description = TranslationService.resolve(translation, '', [], '', description, 'description');
                    // no translation was found for controller
                    if(translated_description == description) {
                        // fallback to current view translation
                        description = TranslationService.resolve(this.view.getTranslation(), 'view', [this.view.getId(), 'actions'], action.id, description, 'description');
                        if(translated_description == description) {
                            // fallback to translation for the default view of the same type as the current view
                            description = TranslationService.resolve(this.view.getTranslation(), 'view', [this.view.getType() + '.default', 'actions'], action.id, description, 'description');
                        }
                    }
                    else {
                        description = translated_description;
                    }

                    let defer = $.Deferred();
                    let $description = $('<p />').html(description.replace(/\n/g, "<br />"));

                    if(action.hasOwnProperty('confirm') && action.confirm) {
                        // params dialog
                        if(Object.keys(missing_params).length) {
                            let $dialog = UIHelper.createDialog(this.view.getUuid()+'_' + action.id + '_custom_action_dialog', TranslationService.instant('SB_ACTIONS_PROVIDE_PARAMS'), TranslationService.instant('SB_DIALOG_SEND'), TranslationService.instant('SB_DIALOG_CANCEL'));
                            $dialog.find('.mdc-dialog__content').append($description);
                            await this.view.decorateActionDialog($dialog, action, dialog_params, object, user, parent);
                            $dialog.addClass('sb-view-dialog').appendTo(this.view.getContainer());
                            $dialog
                                .on('_accept', () => defer.resolve($dialog.data('result')))
                                .on('_reject', () => defer.reject() );
                            $dialog.trigger('Dialog:_open');
                        }
                        // confirm dialog
                        else {
                            // display confirmation dialog with checkbox for archive
                            let $dialog = UIHelper.createDialog(this.view.getUuid()+'_' + action.id + '_confirm-action-dialog', TranslationService.instant('SB_ACTIONS_CONFIRM'), TranslationService.instant('SB_DIALOG_ACCEPT'), TranslationService.instant('SB_DIALOG_CANCEL'));
                            $dialog.find('.mdc-dialog__content').append($description);
                            $dialog.appendTo(this.view.getContainer());
                            $dialog
                                .on('_accept', () => defer.resolve())
                                .on('_reject', () => defer.reject() );
                            $dialog.trigger('Dialog:_open');
                        }
                    }
                    else {
                        // params dialog
                        if(Object.keys(missing_params).length) {
                            let $dialog = UIHelper.createDialog(this.view.getUuid()+'_' + action.id + '_custom_action_dialog', TranslationService.instant('SB_ACTIONS_PROVIDE_PARAMS'), TranslationService.instant('SB_DIALOG_SEND'), TranslationService.instant('SB_DIALOG_CANCEL'));
                            $dialog.find('.mdc-dialog__content').append($description);
                            await this.view.decorateActionDialog($dialog, action, dialog_params, object, user, parent);
                            $dialog.addClass('sb-view-dialog').appendTo(this.view.getContainer());
                            $dialog
                                .on('_accept', () => defer.resolve($dialog.data('result')))
                                .on('_reject', () => defer.reject() );
                            $dialog.trigger('Dialog:_open');
                        }
                        // perform action
                        else {
                            defer.resolve();
                        }
                    }

                    defer.promise().then( async (result:any) => {
                        // mark action button as loading
                        let $action_button = $button;
                        if($button.prop('nodeName') != 'BUTTON') {
                            $action_button = $button.closest('.mdc-menu-surface--anchor').find('.mdc-button');
                        }
                        $disable_overlay.show();
                        $action_button.addClass('mdc-button--spinner');
                        try {
                            await this.view.performAction(action, {...resulting_params, ...result}, response_descr);
                        }
                        catch(response) {
                            console.debug('unexpected error while performing action', response);
                        }
                        // restore action button
                        $action_button.removeClass('mdc-button--spinner');
                        setTimeout( () => $disable_overlay.hide(), 1000);
                    })
                    .catch( () => {
                        $button.closest('button').removeClass('mdc-button--spinner');
                        setTimeout( () => $disable_overlay.hide(), 1000);
                    });
                }
                catch(response) {
                    console.warn('unknown error', response);
                    // make sure to restore action button
                    setTimeout( () => {
                            $disable_overlay.hide();
                            $button.closest('button').removeClass('mdc-button--spinner');
                        }, 100);
                    await this.view.displayErrorFeedback(this.view.getTranslation(), response);
                }
            }
            // c) open context in popup
            else if(action.hasOwnProperty('context')) {
                // this is actually a route
            }
        });
    }

    /**
     * @deprecated
     */
    /*
    protected async decorateViewActionDialog($dialog: JQuery, action: any, params: any) {
        let $elem = $('<div />');

        let widgets:any = {};

        // load translation related to controller
        let translation = await ApiService.getTranslation(action.controller.replaceAll('_', '\\'));

        for(let field of Object.keys(params)) {

            let def = params[field];

            let model_fields:any = {};
            model_fields[field] = def;

            let view_fields:any = {};
            view_fields[field] =  {
                "type": "field",
                "value": field
            };

            let config = WidgetFactory.getWidgetConfig(this.view, field, translation, model_fields, view_fields);

            let widget:Widget = WidgetFactory.getWidget(this, config.type, config.title, '', config);
            widget.setMode('edit');
            widget.setReadonly(config.readonly);

            if(def.hasOwnProperty('default')) {
                widget.setValue(def.default);
            }

            let $node = widget.render();
            $node.css({'margin-bottom': '24px'});
            $elem.append($node);
            widgets[field] = widget;
        }

        $dialog.find('.mdc-dialog__content').append($elem);

        $dialog.on('_accept', () => {
            let result:any = {};
            // send payload to target controller

            // read result :
            // if no error refresh view
            // otherwise display error
            for(let field of Object.keys(widgets)) {
                let widget = widgets[field];
                result[field] = widget.getValue();
            }
            $dialog.data('result', result);
        });

    }
    */

    /**
     * @deprecated - @see View::performAction
     */
    protected async performViewAction(action:any, params:any, translation: any, response_descr: any = {}) {
        try {
            let content_type:string = 'application/json';

            if(response_descr.hasOwnProperty('content-type')) {
                content_type = response_descr['content-type'];
            }

            const result = await ApiService.call("/", {do: action.controller, ...params}, content_type);
            const status = ApiService.getLastStatus();
            const headers = ApiService.getLastHeaders();
            // handle binary data response
            if(content_type != 'application/json') {
                let blob = new Blob([result], {type: content_type});
                let filename = "file.download";
                if(headers.hasOwnProperty('content-disposition')) {
                    const parts = headers['content-disposition'].split('=');
                    if(parts.length > 1) {
                        filename = parts[1].slice(1, -1);
                    }
                }
                saveAs(blob, filename);
            }

            // handle HTTP 202 (accepted - no change)
            if(status == 202) {
                console.debug('Layout::performViewAction - status `202`: no change');
                // nothing to perform
                // #todo - show snack
                // let $snack = UIHelper.createSnackbar(TranslationService.instant('SB_ACTIONS_NOTIFY_ACTION_SENT', 'Action request sent.'), '', '', 4000);
                // this.$container.append($snack);
            }
            // handle HTTP 205 (reset content)
            else if(status == 205) {
                console.debug('Layout::performViewAction - status `205`: closing context');
                // mark context as changed to refresh parent lists or views showing deleted object
                this.view.setChanged();
                // close context
                await this.view.closeContext();
            }
            // handle other HTTP status (200 - success, 201 - created, 204 - no content)
            else {
                console.debug('Layout::performViewAction - status `other`: refreshing main context');
                // refresh main view of current context
                let parentView: View = this.view.getContext().getView();
                // #memo - this will trigger updatedContext
                await parentView.onchangeView();

                // #memo - this will trigger updatedContext
                // await this.view.onchangeView();
            }
        }
        catch(response) {
            // #todo : upon 403, redirect to /auth
            // if a 403 response is received, we assume that the user is not identified: redirect to /auth
            // if(response.status == 403) {
            //     window.location.href = '/auth';
            // }
            await this.view.updatedContext();
            await this.view.displayErrorFeedback(translation, response);
        }
    }

    /**
     * Meant for date & datetime fields
     * #todo - adapt and complete based on retrieved locale from equal (@see packages/core/i18n/.../locale.json)
     */
    public getMomentFormatFromUsage(usage?: string): string {
        let moment_format: string = moment.localeData().longDateFormat('L');

        if(!usage) {
            return moment_format;
        }

        if(usage === 'date' || usage === 'date/medium' || usage === 'date/plain.medium') {
            // 06/08/2023
            moment_format = moment.localeData().longDateFormat('L');
        }
        else if(usage === 'date/short' || usage === 'date/plain.short') {
            // 06/08/23
            moment_format = (moment.localeData().longDateFormat('L')).replace(/YYYY/g,'YY');
        }
        else if(usage === 'date/plain.day') {
            // Sunday 06/08/2023
            moment_format = 'dddd ' + moment.localeData().longDateFormat('L');
        }
        else if(usage === 'date/plain.short.day') {
            // Su 06/08/23
            moment_format = 'dd ' + (moment.localeData().longDateFormat('L')).replace(/YYYY/g,'YY');
        }
        else if(usage === 'month' || usage.indexOf('date/month') == 0) {
            // Aug 2023
            moment_format = 'MMM YYYY';
        }
        return moment_format;
    }

}

export default Layout;
