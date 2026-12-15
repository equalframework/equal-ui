import Widget from "./Widget";
import Popover from "../Popover";
import { View, Layout, EntityHelper } from "../equal-lib";
import { UIHelper } from '../material-lib';
import { ApiService, TranslationService } from "../equal-services";
import Domain from "../Domain";

export default class WidgetMany2One extends Widget {


    constructor(layout: Layout, label: string, value: any, config: any) {
        super(layout, label, value, config);
    }

    public setValue(value: any) {
        super.setValue(value);
        if(!value) {
            this.config.object_id = 0;
        }
        else if(typeof value == 'object' && value.hasOwnProperty('id')) {
            this.config.object_id = value.id;
        }
        return this;
    }

    public render(): JQuery {
        console.debug('WidgetMany2One::render', this.config, this.value);
        // in view mode, we should have received a string
        // in edit mode (or after a view refresh), a map `{id: , name: }` or NULL
        let value: any = (!this.value) ? '' : ((typeof this.value == 'object' && this.value.hasOwnProperty('name')) ? this.value.name : this.value.toString());

        const debugPopoversEnabled = this.mode === 'view' && this.getLayout().getView().getEnv()?.debug;
        this.destroyPopovers();

        // remember original value
        this.config.original_value = value;

        // #todo : display many2one as sub-forms

        // on right side of widget, add an icon to open the target object (current selection) into a new context
        let $button_open = UIHelper.createButton('m2o-actions-open-' + this.id, '', 'icon', 'open_in_new');
        let $button_create = UIHelper.createButton('m2o-actions-create-' + this.id, '', 'icon', 'add');


        switch(this.mode) {

            case 'edit':
                let objects: Array<any> = [];
                this.$elem = $('<div />');

                if(this.config.layout == 'list') {
                    this.$elem.css({"width": "calc(100% - 10px)"});
                }

                // #memo - style is set on .sb-widget.sb-widget-mode-edit.sb-widget-type-many2one .mdc-icon-button
                let $button_reset = UIHelper.createButton('m2o-actions-reset-' + this.id, '', 'icon', 'close')
                    .addClass('sb-button-inner')
                    .hide();

                let $select = UIHelper.createInput('m2o-input-' + this.id, this.label, value, this.config.description, '', this.readonly)
                    .addClass('mdc-menu-surface--anchor')
                    .css({"width": "100%", "display": "inline-block"});

                let $input = $select.find('input');
                let $menu = UIHelper.createMenu('m2o-menu-' + this.id).appendTo($select);
                let $menu_list = UIHelper.createList('m2o-menu-list-' + this.id).appendTo($menu);
                let $link_search = UIHelper.createListItem('m2o-actions-search-' + this.id, '<a style="text-decoration: underline;">' + TranslationService.instant('SB_WIDGETS_MANY2ONE_ADVANCED_SEARCH')+'</a>');
                let $link_instant = UIHelper.createListItem('m2o-actions-instant-' + this.id, '<a style="text-decoration: underline;">' + TranslationService.instant('SB_ACTIONS_BUTTON_CREATE')+' "{value}"'+'</a>');

                let has_action_open = this.config.has_action_open;
                let has_action_create = this.config.has_action_create;
                let has_action_reset = true;

                UIHelper.decorateMenu($menu);

                $button_reset.on('click', (event:any) => {
                    this.setValue(null);
                    $select.attr('data-selected', 0);
                    $select.find('input').val('').trigger('change');
                    $button_reset.hide();
                    $button_open.hide();
                    $select.find('input').prop('readonly', false);
                    this.$elem.trigger('_updatedWidget');
                });

                if(this.readonly) {
                    has_action_reset = false;
                }

                if(value.length || this.readonly || !has_action_create) {
                    has_action_create = false;
                    $button_create.hide();
                }

                if(!this.value || !has_action_open) {
                    has_action_open = false;
                    $button_open.hide();
                }

                if(has_action_open || has_action_create) {
                    $select.css({"width": "calc(100% - 48px)"});
                }

                this.$elem.append($select);

                if(this.config.hasOwnProperty('object_id') && this.config.object_id > 0) {
                    $select.attr('data-selected', this.config.object_id);
                }

                if(has_action_open) {
                    this.$elem.append($button_open);
                    let view_type = 'form';
                    let view_name = (this.config.hasOwnProperty('view_name')) ? this.config.view_name : 'default';
                    if(this.config.hasOwnProperty('header')) {
                        if(this.config.header.hasOwnProperty('view')) {
                            let parts = this.config.header.view.split('.');
                            if(parts.length) {
                                view_type = <string> parts.shift();
                            }
                            if(parts.length) {
                                view_name = <string> parts.shift();
                            }
                        }
                    }
                    // open targeted object in new context
                    $button_open.on('click', async () => {
                        const object_id = parseInt($select.attr('data-selected') ?? '0');
                        console.debug('WidgetMany2one: received open request for object', object_id);
                        if(object_id > 0) {
                            await this.getLayout().openContext({
                                entity: this.config.foreign_object,
                                type: view_type,
                                mode: 'edit',
                                name: view_name,
                                domain: ['id', '=', object_id],
                                callback: (data:any) => {
                                    if(data && data.selection && data.objects && data.selection.length) {
                                        // we should have received a single (partial) object with up-to-date name and id
                                        let object = data.objects.find( (o:any) => o.id == data.selection[0] );
                                        this.setValue({id: object.id, name: object.name});
                                        // update widget displayed value in case it is not part of a view (e.g. filters)
                                        $select.find('input').val(object.name).trigger('change');
                                        this.$elem.trigger('_updatedWidget');
                                    }
                                }
                            });
                        }
                    });
                }

                if(has_action_create) {
                    this.$elem.append($button_create);
                    // open creation form in new context
                    $button_create.on('click', async () => {
                        console.debug('WidgetMany2one:: received click on button create', this.config);

                        /*
                            Expected structure is as follow :
                            "component": {
                                "name": "createOwner",
                                "data": {
                                    "condo_id": "object.condo_id",
                                    "ownership_id": "object.id",
                                }
                            }

                            Example of component invocation:
                                    window.dispatchEvent(new CustomEvent('App:open-component', {
                                        detail: {
                                            component: 'createOwner', // name registered in components registry
                                            data: {
                                                ...
                                            },
                                            onSuccess: () => console.log('Success callback'),
                                            onError: () => console.error('Error callback'),
                                        }
                                    }));
                        */

                        // a) reference to a dedicated component is present
                        if(this.config.hasOwnProperty('component')) {
                            let data = {...this.config.component?.data};

                            // inject data & interpolate with object if provided
                            if(this.config.object) {
                                Object.keys(data).forEach((key) => {
                                    const val = data[key];
                                    if(typeof val === 'string' && val.includes('object.')) {
                                        // Replace the value with the direct reference if it's "object.x", otherwise keep the original value
                                        const objectFieldMatch = /^object\.([a-zA-Z0-9_]+)$/.exec(val);
                                        if(objectFieldMatch) {
                                            const field = objectFieldMatch[1];
                                            const target = (this.config.object && this.config.object.hasOwnProperty(field)) ? this.config.object[field] : null;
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
                            }

                            const handleError = (err: any) => {
                                console.log('call to component returned as cancelled (or error)');
                            };

                            const handleSuccess = (data: any) => {
                                if(data && data.selection && data.objects && data.selection.length) {
                                    $button_create.hide();
                                    $button_open.show();
                                    // m2o relations are always loaded as an object with {id:, name:}
                                    let object = data.objects.find( (o:any) => o.id == data.selection[0] );
                                    this.setValue({id: object.id, name: object.name});
                                    // update widget displayed value in case it is not part of a view (e.g. filters)
                                    $select.find('input').val(object.name).trigger('change');
                                    this.$elem.trigger('_updatedWidget');
                                }
                            };

                            // dispatcher event (to be handled by target app `App`)
                            window.dispatchEvent(
                                new CustomEvent('equal-ui:open-component', {
                                    detail: {
                                        component: this.config.component.name,
                                        data: data,
                                        onSuccess: (res: any) => handleSuccess(res),
                                        onError: (err: any) => handleError(err)
                                    }
                                })
                            );

                        }
                        // b) use ORM for new object creation
                        else {
                            let view_type = 'form';
                            let view_name = (this.config.hasOwnProperty('view_name')) ? this.config.view_name : 'default';
                            let domain: any = [];
                            if(this.config.hasOwnProperty('domain')) {
                                domain = this.config.domain;
                            }
                            let contextDomain = new Domain(domain);
                            let value: string = <string> $select.find('input').val();
                            if(value.length > 0) {
                                contextDomain.merge(new Domain(['name', '=', value]));
                            }
                            if(this.config.hasOwnProperty('header')) {
                                if(this.config.header.hasOwnProperty('actions') && this.config.header.actions.hasOwnProperty('ACTION.CREATE') ) {
                                    if(this.config.header.actions['ACTION.CREATE'] && Array.isArray(this.config.header.actions['ACTION.CREATE'])) {
                                        let action: any = this.config.header.actions['ACTION.CREATE'][0];
                                        if(action.hasOwnProperty('domain')) {
                                            let tmpDomain = new Domain(action.domain);
                                            tmpDomain.parse(this.config?.object ?? {}, this.getLayout().getView().getUser(), {}, this.getLayout().getEnv());
                                            contextDomain.merge(new Domain(tmpDomain.toArray()));
                                        }
                                        if(action.hasOwnProperty('view_id')) {
                                            let parts = action.view_id.split('.');
                                            if(parts.length) {
                                                view_type = <string> parts.shift();
                                            }
                                            if(parts.length) {
                                                view_name = <string> parts.shift();
                                            }
                                        }
                                    }
                                }
                            }
                            try {
                                await this.getLayout().openContext({
                                    entity: this.config.foreign_object,
                                    type: view_type,
                                    mode: 'edit',
                                    purpose: 'create',
                                    domain: contextDomain.toArray(),
                                    name: view_name,
                                    callback: (data:any) => {
                                        if(data && data.selection && data.objects && data.selection.length) {
                                            $button_create.hide();
                                            $button_open.show();
                                            // m2o relations are always loaded as an object with {id:, name:}
                                            let object = data.objects.find( (o:any) => o.id == data.selection[0] );
                                            this.setValue({id: object.id, name: object.name});
                                            // update widget displayed value in case it is not part of a view (e.g. filters)
                                            $select.find('input').val(object.name).trigger('change');
                                            this.$elem.trigger('_updatedWidget');
                                        }
                                    }
                                });
                            }
                            catch(response) {
                                console.warn('request failed', response);
                                this.getLayout().getView().displayErrorFeedback(this.getLayout().getView().getTranslation(), response);
                            }
                        }
                    });
                }

                let createInstant = async () => {
                    let value:string = <string> $select.find('input').val();
                    if(value.length <= 0) {
                        return;
                    }
                    // attempt create a new item based with value as name
                    try {
                        let object = await ApiService.create(this.config.foreign_object, {name: value});
                        // if successful, select the newly created item
                        this.setValue({id: object.id, name: value});
                        // update widget displayed value in case it is not part of a view (e.g. filters)
                        $input.val(value).trigger('change');
                        this.$elem.trigger('_updatedWidget');
                    }
                    catch(response) {
                        console.warn('request failed', response);
                        this.getLayout().getView().displayErrorFeedback(this.getLayout().getView().getTranslation(), response);
                    }
                };

                let openSelectContext = () => {
                    let tmpDomain = new Domain([]);
                    if(this.config.hasOwnProperty('domain')) {
                        tmpDomain.merge(new Domain(this.config.domain));
                    }
                    tmpDomain.parse(this.config?.object ?? {}, this.getLayout().getView().getUser(), {}, this.getLayout().getEnv());

                    this.getLayout().openContext({...this.config,
                        entity: this.config.foreign_object,
                        /*
                        type: (this.config.hasOwnProperty('view_type'))?this.config.view_type:'list',
                        name: (this.config.hasOwnProperty('view_name'))?this.config.view_name:'default',
                        */
                        type: 'list',
                        name: 'default',
                        domain: tmpDomain.toArray(),
                        mode: 'view',
                        purpose: 'select',
                        limit: 25,
                        callback: (data:any) => {
                            if(data && data.selection && data.objects && data.selection.length) {
                                // m2o relations are always loaded as an object with {id:, name:}
                                let object = data.objects.find( (o:any) => o.id == data.selection[0] );
                                this.setValue({id: object.id, name: object.name});
                                // update widget displayed value in case it is not part of a view (e.g. filters)
                                $select.find('input').val(object.name).trigger('change');
                                // trigger parent view refresh
                                this.$elem.trigger('_updatedWidget');
                            }
                        }
                    });
                };

                let query = '';
                let domain = '';

                let feedObjects = async () => {
                    console.debug('WidgetMany2One::feedObjects (call)');
                    if(!$input.length) {
                        return;
                    }
                    let val = <string> $input.val();
                    let parts: string[] = val.trim().split(" ");
                    let current_domain = JSON.stringify(this.config.domain ?? []);

                    if(val != query || current_domain != domain || !objects.length) {
                        query = val;
                        domain = current_domain;

                        let domainArray = [];
                        for(let word of parts) {
                            if(word.length > 0) {
                                const cond = ['name', 'ilike', '%' + word + '%'];
                                domainArray.push(cond);
                            }
                        }
                        let tmpDomain = new Domain(domainArray);
                        if(this.config.hasOwnProperty('domain')) {
                            tmpDomain.merge(new Domain(this.config.domain));
                        }
                        tmpDomain.parse(this.config?.object ?? {}, this.getLayout().getView().getUser(), {}, this.getLayout().getEnv());

                        // fetch first objects from config.foreign_object (use config.domain) + add an extra line ("advanced search...")
                        try {
                            let response = await ApiService.collect(
                                    this.config.foreign_object,
                                    tmpDomain.toArray(),
                                    ['id', 'name'],
                                    this.config.order ?? 'id',
                                    this.config.sort ?? 'asc',
                                    0,
                                    this.config.limit ?? 5,
                                    this.config.lang ?? '',
                                    this.config.controller ?? 'model_collect'
                                );
                            objects = response;
                            $menu_list.empty();
                            for(let object of objects) {
                                UIHelper.createListItem(this.id + '-object-' + object.id, (object.name ?? '').replaceAll(' ', '&nbsp;'))
                                    .appendTo($menu_list)
                                    .attr('id', object.id)
                                    // #memo - a handler is set on item click as well in the menu
                                    .on('click', (event) => {
                                        console.debug('WidgetMany2one: received click on item', object.id);
                                        $select.attr('data-selected', object.id);
                                        $input.val(object.name ?? '').trigger('change');
                                        $button_reset.show();
                                        $select.find('input').prop('readonly', true);
                                        $select.trigger('update');
                                    })
                            }
                            if(objects.length) {
                                if(objects.length == 1 && (!this.config.hasOwnProperty('autoselect') || this.config.autoselect == true)) {
                                    // if list is exactly 1 object long : auto select
                                    let object = objects[0];
                                    $select.attr('data-selected', object.id);
                                    $input.val(object.name ?? '').trigger('change');
                                    $select.trigger('update');
                                }
                                else {
                                    $menu_list.append(UIHelper.createListDivider());
                                }
                            }
                            // advanced search button
                            $link_search.on('click', openSelectContext);
                            $menu_list.append($link_search);
                            // instant creation link
                            if(val.length > 0 && this.config.has_action_create) {
                                let $label = $link_instant.find('a');
                                $label.text($label.text().replace('{value}', val));
                                $link_instant.on('click', () => createInstant());
                                $menu_list.append($link_instant);
                            }
                        }
                        catch(response) {
                            console.warn('request failed', response);
                        }
                    }

                    // make the menu sync with its parent width (menu is 'fixed')
                    $select.find('.mdc-menu-surface').width(<number> $select.width());
                };

                if(/*this.config.layout == 'form' &&*/ !this.readonly) {
                    console.debug('WidgetMany2One: setting up listener on $select');

                    if(!has_action_open && !has_action_create) {
                        // #memo - reset button uses absolute positioning
                        $button_reset.css({"right": "-5px"});
                        $select.find('input').css({'width': 'calc(100% - 40px)'});
                    }
                    else {
                        // make room for reset button
                        $button_reset.css({"right": "45px"});
                        $select.find('input').css({'width': 'calc(100% - 50px)'});
                    }

                    // insert before other buttons, if any, to respect tabindex
                    $button_reset.insertAfter($select);

                    if(value.length && !this.readonly) {
                        $button_reset.show();
                        $select.find('input').prop('readonly', true);
                    }

                    // debounce
                    let timeout:any = null;

                    $select.find('input').on('keydown', (event: any) => {
                            console.debug('WidgetMany2One: $select received keydown');
                            // tab
                            if(event.which == 9) {
                                $menu.trigger('_close');
                            }
                        });

                    $select.find('input').on('keyup', (event: any) => {
                        console.debug('WidgetMany2One: $select received keyup');
                        // tab
                        if(event.which == 9) {
                            // do nothing
                        }
                        // esc
                        else if(event.which == 27) {
                            // revert to initial value, if any
                            $select.find('input').val(this.config.original_value).trigger('change');
                            $select.attr('data-selected', 0);
                            if(this.config.original_value.length) {
                                $button_reset.show();
                                $select.find('input').prop('readonly', true);
                            }
                            $menu.trigger('_close');
                        }
                        // enter
                        else if(event.which == 13) {
                            // #memo - this triggers a click on the menu, which triggers a menu close
                            $menu.trigger('_select');
                        }
                        // up arrow
                        else if(event.which == 38) {
                            $menu.trigger('_moveup');
                        }
                        // down arrow
                        else if(event.which == 40) {
                            $menu.trigger('_movedown');
                        }
                        // new char
                        else {
                            // update results
                            let original_instant_label:string = TranslationService.instant('SB_ACTIONS_BUTTON_CREATE')+' "{value}"';
                            $link_instant.find('a').text(original_instant_label.replace('{value}', <string> $select.find('input').val()));
                            if(timeout) {
                                clearTimeout(timeout);
                            }
                            timeout = setTimeout( async () => {
                                timeout = null;
                                await feedObjects();
                                $menu.trigger('_resize');
                                $menu.trigger('_reset');
                            }, 250);
                        }
                    });
                }
                else {
                    console.debug('WidgetMany2One:: ignored setting up listener on $select');
                }

                // upon value change, relay updated value to parent layout
                $select.on('update', (event) => {
                    console.debug('WidgetMany2One: received update event', $select.attr('data-selected'));
                    // m2o relations are always loaded as an object with {id:, name:}
                    const selected = parseInt($select.attr('data-selected') ?? '0');
                    let object: any = objects.find(o => o.id === selected);
                    if(object) {
                        if(this.config.has_action_open) {
                            $button_open.show();
                        }
                        $button_create.hide();
                        this.setValue({id: object.id, name: object.name});
                        // #memo - this will give the focus back to the input
                        this.$elem.trigger('_updatedWidget');
                    }
                    else {
                        if(this.config.has_action_create) {
                            $button_create.show();
                        }
                        $button_open.hide();
                    }
                });

                // #memo - dealing with blur event leads to edge cases
                /*
                $select.find('input').on('blur', (event:any) => {
                    event.stopPropagation();
                    // blur can result from a click on an item, wait for the click handler to proceed
                    setTimeout( () => {
                        $menu.trigger('_close');
                    }, 100);
                });
                */

                $select.find('input').on('focus', async (event:any) => {
                    let selection: number = parseInt(<string> $select.attr('data-selected')) || 0;
                    console.debug('WidgetMany2one: received focus event on input', $select.attr('data-selected'), selection, $menu);
                    if(selection == 0 && !$menu.hasClass('mdc-menu-surface--open')) {
                        await feedObjects();
                        $menu.trigger('_open');
                    }
                });

                // #memo - we condition load on init to fields with empty values AND having a domain set
                // (to prevent burst requests when view is displayed in edit mode)
                /*
                if( (!value || !value.length) && domain.length) {
                    setTimeout( async () => {
                            await feedObjects();
                            $menu.trigger('_open');
                        }, 250);
                }
                */
                break;
            case 'view':
            default:
                this.$elem = $('<div />');
                let $viewInput = UIHelper.createInputView('m2o_' + this.id, this.label, value, this.config.description);

                switch(this.config.layout) {
                    case 'form':
                        $viewInput.css({"width": "calc(100% - 48px)", "display": "inline-block"});

                        this.$elem.append($viewInput);

                        if(value.length && this.config.has_action_open) {
                            this.$elem.append($button_open);
                            // open targeted object in new context
                            $button_open.on('click', async () => {
                                if(this.config.hasOwnProperty('object_id') && this.config.object_id && this.config.object_id > 0) {
                                    let view_type = 'form';
                                    let view_name = (this.config.hasOwnProperty('view_name')) ? this.config.view_name : 'default';
                                    this.getLayout().openContext({
                                        entity: this.config.foreign_object,
                                        type: view_type,
                                        name: view_name,
                                        domain: ['id', '=', this.config.object_id]
                                    });
                                }
                            });
                        }

                        if(debugPopoversEnabled) {
                            this.createPopovers();
                        }
                        else {
                            this.$elem.attr('title', value);
                        }
                        break;
                    case 'list':
                    default:
                        this.$elem.text(value)
                            .attr('title', value)
                            .addClass('sb-string-flow')
                            .css({"cusor": "pointer"});

                        if(this.config.hasOwnProperty('wrap') && this.config.wrap) {
                            this.$elem.addClass('sb-string-wrap');
                        }

                        if(this.config.interactions === false) {
                            this.$elem
                                .css({"cursor": "default", "text-decoration": "none"})
                                .on('click', (event: any) => {
                                    event.stopPropagation();
                                });
                        }
                        else if(this.is_first) {
                            // by convention, first column of each row opens the object no matter the type of the field
                            this.$elem.addClass('is-first');
                        }
                        else {
                            // open targeted object in new context only if parent view didn't disable click/open interactions
                            const view = this.getLayout().getView();
                            let view_schema: any = view.getViewSchema();

                            this.$elem.on('click', async (event: any) => {
                                const interactions = view_schema.layout?.interactions ?? (view_schema.interactions ?? {});

                                const context = {
                                    entity: this.config.foreign_object,
                                    type: 'form',
                                    name: (this.config.hasOwnProperty('view_name')) ? this.config.view_name : 'default',
                                    domain: ['id', '=', this.config.object_id]
                                };

                                if(event.ctrlKey || event.metaKey) {
                                    if(interactions.hasOwnProperty('ctrl_click') && interactions.ctrl_click === false) {
                                        console.debug('view with explicit discard of ctrl_click event');
                                        return;
                                    }

                                    const url = new URL(window.location.href);
                                    const usesHashRouting = /^#\//.test(url.hash);
                                    if(usesHashRouting) {
                                        // example: /app/#/?context=...
                                        url.hash = `/?${new URLSearchParams({context: JSON.stringify(context)})}`;
                                    }
                                    else {
                                        // example: /app/current-route?context=...
                                        url.searchParams.set('context', JSON.stringify(context));
                                        url.hash = '';
                                    }
                                    window.open(url.toString(), '_blank', 'noopener');
                                }
                                else {
                                    if(
                                        (interactions.hasOwnProperty('click') && interactions.click === false)
                                        || (interactions.hasOwnProperty('open') && interactions.open === false)
                                    ) {
                                        console.debug('view with explicit discard of click event');
                                        return;
                                    }

                                    this.getLayout().openContext(context);
                                }

                                event.stopPropagation();
                            });
                        }
                }
                break;
        }

        this.applyHeading();

        return this.$elem
            .addClass('sb-widget')
            .addClass('sb-widget-type-many2one')
            .addClass('sb-widget-mode-' + this.mode)
            .attr('id', this.getId())
            .attr('data-type', this.config.type)
            .attr('data-field', this.config.field)
            .attr('data-usage', this.config.usage || '');
    }

    private createPopovers() {
        const env = this.getLayout().getView().getEnv();
        if(this.mode !== 'view' || !env?.debug) {
            return;
        }

        const $label = this.$elem.find('.sb-ui-text-field-label').first();
        const $input = this.$elem.find('.sb-ui-text-field-input').first();
        const $description = this.$elem.find('.sb-ui-text-field-helper').first();

        // remove title attributes, if any - to prevent hover conflict with popovers
        this.$elem.removeAttr('title');
        $input.removeAttr('title');
        $description.removeAttr('title');
        $label.removeAttr('title');

        const entity = this.getLayout().getEntity();
        const field = this.config.field ?? '';

        if($label.length) {
            const url = '/workbench/#/package/' + EntityHelper.getPackageName(entity) + '/model/' + EntityHelper.getClassName(entity) + '/translations?tab=model&field=' + field + '-label'
            new Popover($label, {
                title: 'Label translation',
                body: $('<div />')
                    .append($('<div />').html('Field: <b>' + field + '</b>'))
                    .append($('<div />').html('Label: <b>' + this.label + '</b>')),
                externalLink: url,
                clipboardValue: this.label,
                group: this.getPopoverGroup(),
                openDelay: 800,
                closeDelay: 300
            });
        }

        if($input.length) {
            const url = '/workbench/#/package/' + EntityHelper.getPackageName(entity) + '/model/' + EntityHelper.getClassName(entity) + '/fields?field=' + field
            new Popover($input, {
                title: 'Field info',
                body: $('<div />')
                    .append($('<div />').html('Field: <b>' + field + '</b>'))
                    .append($('<div />').html('Type: <b>' + (this.config.type ?? '') + '</b>'))
                    .append($('<div />').html('Usage: <b>' + (this.config.usage ?? '') + '</b>')),
                externalLink: url,
                clipboardValue: this.value,
                group: this.getPopoverGroup(),
                openDelay: 800,
                closeDelay: 300
            });
        }

        if($description.length && String(this.config.description ?? '').trim().length) {
            const url = '/workbench/#/package/' + EntityHelper.getPackageName(entity) + '/model/' + EntityHelper.getClassName(entity) + '/translations?tab=model&field=' + field + '-description'
            new Popover($description, {
                title: 'Description translation',
                body: $('<div />')
                    .append($('<div />').html('Field: <b>' + field + '</b>')),
                externalLink: url,
                clipboardValue: this.config.description,
                group: this.getPopoverGroup(),
                openDelay: 800,
                closeDelay: 300
            });
        }
    }
}
