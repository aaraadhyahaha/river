"""A launcher stand-in: a layer surface that takes the keyboard. Writes its text to argv[1]."""
import sys
from ctypes import CDLL
CDLL("libgtk4-layer-shell.so")
import gi
gi.require_version("Gtk", "4.0"); gi.require_version("Gtk4LayerShell", "1.0")
from gi.repository import Gtk, Gtk4LayerShell as L
def up(app):
    w = Gtk.ApplicationWindow(application=app, default_width=400, default_height=60); e = Gtk.Entry(); w.set_child(e)
    L.init_for_window(w); L.set_layer(w, L.Layer.OVERLAY); L.set_keyboard_mode(w, L.KeyboardMode.EXCLUSIVE)
    e.connect("changed", lambda e: open(sys.argv[1], "w").write(e.get_text())); w.present(); e.grab_focus()
a = Gtk.Application(application_id="river.lab.layer"); a.connect("activate", up); a.run([])
