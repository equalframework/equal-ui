import Widget from "./Widget";
import { Layout } from "../equal-lib";
import { UIHelper } from "../material-lib";
import { TranslationService } from "../equal-services";

export default class WidgetSecret extends Widget {

    private static readonly MASK = '••••••••••••••••';

    constructor(layout: Layout, label: string, value: any, config: {}) {
        super(layout, label, value, config);
    }

    public toString(): string {
        return WidgetSecret.MASK;
    }

    public change(value: any) {
        this.value = value ?? '';

        if(this.isEditablePassword()) {
            this.$elem.find('input')
                .val(this.value)
                .trigger('input');
        }

        return this;
    }

    public render(): JQuery {
        const helper = TranslationService.instant(
            'SB_SECRET_VALUE_HIDDEN',
            'For security reasons, this value cannot be displayed.'
        );

        if(this.isEditablePassword()) {
            this.renderPasswordInput();
        }
        else if(this.config.layout === 'list') {
            this.$elem = $('<div />')
                .addClass('sb-widget-secret-compact')
                .attr('title', helper)
                .append($('<span />').text(WidgetSecret.MASK))
                .append($('<span aria-hidden="true">lock</span>').addClass('material-icons'));
        }
        else {
            this.$elem = UIHelper.createInputView(
                'widget-secret_' + this.getId(),
                this.label,
                WidgetSecret.MASK,
                helper,
                '',
                true,
                'filled',
                'lock'
            );

            this.$elem.find('input')
                .attr('autocomplete', 'new-password');
        }

        this.applyHeading();

        return this.$elem
            .addClass('sb-widget')
            .addClass('sb-widget-type-secret')
            .addClass('sb-widget-mode-' + this.mode)
            .attr('id', this.getId())
            .attr('data-type', this.config.type)
            .attr('data-field', this.config.field)
            .attr('data-usage', this.config.usage || '');
    }

    private isEditablePassword(): boolean {
        return this.mode === 'edit'
            && !this.readonly
            && String(this.config.usage ?? '').indexOf('password') === 0;
    }

    private renderPasswordInput(): void {
        const showPasswordLabel = TranslationService.instant(
            'SB_PASSWORD_SHOW',
            'Show password'
        );
        const hidePasswordLabel = TranslationService.instant(
            'SB_PASSWORD_HIDE',
            'Hide password'
        );

        this.$elem = UIHelper.createInput(
            'widget-secret_' + this.getId(),
            this.label,
            '',
            this.config.description ?? '',
            '',
            this.readonly,
            'filled',
            'visibility'
        );

        if(this.config.layout === 'list') {
            this.$elem.css({'width': 'calc(100% - 10px)'});
        }

        const $input = this.$elem.find('input');
        const $toggle = this.$elem.find('.mdc-text-field__icon--trailing');

        $input
            .attr('type', 'password')
            .attr('autocomplete', 'new-password')
            .attr('data-lpignore', 'true')
            .attr('data-1p-ignore', 'true')
            .attr('data-bwignore', 'true')
            .val(this.value ?? '')
            .trigger('input')
            .on('change', (event: any) => {
                const value = $(event.currentTarget).val();
                if(this.value != value) {
                    this.value = value;
                    this.$elem.trigger('_updatedWidget', [false]);
                }
            });

        const setPasswordVisibility = (visible: boolean) => {
            const label = visible ? hidePasswordLabel : showPasswordLabel;
            $input.attr('type', visible ? 'text' : 'password');
            $toggle
                .text(visible ? 'visibility_off' : 'visibility')
                .attr('title', label)
                .attr('aria-label', label)
                .attr('aria-pressed', visible ? 'true' : 'false');
        };

        const togglePasswordVisibility = (event: JQuery.Event) => {
            event.preventDefault();
            event.stopPropagation();
            setPasswordVisibility($input.attr('type') === 'password');
            $input.trigger('focus');
        };

        $toggle
            .attr('title', showPasswordLabel)
            .attr('aria-label', showPasswordLabel)
            .attr('aria-pressed', 'false')
            .on('click', togglePasswordVisibility)
            .on('keydown', (event: JQuery.KeyDownEvent) => {
                if(event.key === 'Enter' || event.key === ' ') {
                    togglePasswordVisibility(event);
                }
            });
    }
}
