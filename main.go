package main

import (
	"context"
	"embed"
	"net/http"
	"runtime"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/menu"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
)

//go:embed all:frontend/dist
var assets embed.FS

//go:embed frontend/public/shoko-icon.png
var aboutIcon []byte

func main() {
	app := NewApp()

	var appMenu *menu.Menu
	if runtime.GOOS == "darwin" {
		appMenu = menu.NewMenu()
		appMenu.Append(menu.AppMenu())
		appMenu.Append(menu.EditMenu())
	}

	err := wails.Run(&options.App{
		Title:     "Shoko",
		Width:     1320,
		Height:    840,
		MinWidth:  980,
		MinHeight: 640,
		Menu:      appMenu,
		AssetServer: &assetserver.Options{
			Assets: assets,
			Middleware: func(next http.Handler) http.Handler {
				return app.AssetMiddleware(next)
			},
		},
		BackgroundColour: &options.RGBA{R: 255, G: 255, B: 255, A: 1},
		OnStartup:        app.startup,
		OnShutdown:       func(context.Context) { app.updates.Close() },
		Bind: []interface{}{
			app,
		},
		Mac: &mac.Options{
			TitleBar: mac.TitleBarHiddenInset(),
			About: &mac.AboutInfo{
				Title:   "Shoko",
				Message: "Personal Research Workspace for Literature, Experiments & Writing",
				Icon:    aboutIcon,
			},
		},
	})

	if err != nil {
		println("Error:", err.Error())
	}
}
