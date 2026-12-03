# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# --- Retro Arcade (R8 on from 1.6.3 code 15) ---
# Readable crash reports in Play Console.
-keepattributes SourceFile,LineNumberTable,*Annotation*,Signature,InnerClasses,EnclosingMethod
-renamesourcefileattribute SourceFile
# Our Capacitor plugins are found by annotation/reflection from the web layer.
-keep class com.retroarcade.app.** { *; }
# Capacitor bridge, plugins and Cordova compatibility layer.
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keep class * extends com.getcapacitor.Plugin { *; }
-keep class org.apache.cordova.** { *; }
-keep class * extends org.apache.cordova.CordovaPlugin { *; }
-keepclassmembers class * { @android.webkit.JavascriptInterface <methods>; }
# Capacitor community/firebase plugins.
-keep class io.capawesome.** { *; }
-keep class com.capacitorjs.** { *; }
-keep class ee.forgr.** { *; }
-dontwarn org.apache.cordova.**
