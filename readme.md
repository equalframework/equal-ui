Check the typescript syntax (lint):

`yarn run tsc`

Use babel to transpile .ts file into .js :

`npm run build`

Generate an app.bundle.js that can be embedded to any .html file:

`npm run webpack`

## Form views: handling a missing object

When a form view receives an empty object collection, its `on_error.missing`
configuration can define how eQualUI reacts. Exactly one of the following
properties can be used:

| Property | Type | Behavior |
| --- | --- | --- |
| `close` | boolean | When `true`, closes the current context and returns to the previous one. |
| `close_all` | boolean | When `true`, closes all contexts in the current frame. |
| `context` | object | Closes all contexts in the current frame, then opens the specified context. |
| `message` | string | Keeps the form open and displays the value in the form body. The value can be a UI translation key or literal text. |

Examples:

```json
{
    "on_error": {
        "missing": {
            "close": true
        }
    }
}
```

```json
{
    "on_error": {
        "missing": {
            "close_all": true
        }
    }
}
```

```json
{
    "on_error": {
        "missing": {
            "context": {
                "entity": "sale\\pay\\Funding",
                "view": "list.default"
            }
        }
    }
}
```

```json
{
    "on_error": {
        "missing": {
            "message": "SB_VIEW_UNKNOWN_OBJECT"
        }
    }
}
```

If `on_error.missing` is absent, empty, or does not contain a valid action,
eQualUI displays the generic `SB_VIEW_UNKNOWN_OBJECT` message. A configuration
that defines more than one action is invalid and produces a warning in the
browser console.

## Many2one preload

In edit mode, a `many2one` widget loads the first five matching objects when
the empty input receives focus. Set `widget.preload` to `false` to wait until
the user enters a search term before collecting objects:

```json
{
    "type": "field",
    "value": "customer_id",
    "widget": {
        "preload": false
    }
}
```

If `preload` is omitted or set to `true`, the default preload remains enabled.
Advanced search remains available when preload is disabled.
