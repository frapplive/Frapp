// Throwaway: one six-digit field, hidden in different ways, to see when iOS offers a code for it.
#import <UIKit/UIKit.h>
#import <objc/runtime.h>
static NSString *mode(void) { return NSProcessInfo.processInfo.environment[@"MODE"] ?: @"plain"; }
static void say(NSString *t) { printf("SAY %s\n", t.UTF8String); fflush(stdout); }

static void dump(void) {
  // What iOS itself has to say about codes: every class and method whose name speaks of them.
  NSRegularExpression *r = [NSRegularExpression regularExpressionWithPattern:@"onetimecode|autofill|otpcode|securitycode" options:NSRegularExpressionCaseInsensitive error:nil];
  BOOL (^hit)(NSString *) = ^BOOL(NSString *s) { return [r firstMatchInString:s options:0 range:NSMakeRange(0, s.length)] != nil; };
  unsigned n = 0; Class *all = objc_copyClassList(&n);
  for (unsigned i = 0; i < n; i++) {
    NSString *name = @(class_getName(all[i]));
    const char *img = class_getImageName(all[i]); if (!img) continue;
    for (int meta = 0; meta < 2; meta++) {
      Class c = meta ? object_getClass(all[i]) : all[i];
      unsigned m = 0; Method *ms = class_copyMethodList(c, &m);
      for (unsigned j = 0; j < m; j++) {
        NSString *sel = NSStringFromSelector(method_getName(ms[j]));
        if (hit(sel) || (hit(name) && m < 60)) say([NSString stringWithFormat:@"METHOD %@ %c[%@ %@]", [@(img) lastPathComponent], meta ? '+' : '-', name, sel]);
      }
      free(ms);
    }
  }
  free(all); say(@"DUMPED");
}

@interface Root : UIViewController <UITextFieldDelegate> @end
@implementation Root { UITextField *_field; }
- (void)viewDidLoad {
  [super viewDidLoad];
  self.view.backgroundColor = UIColor.darkGrayColor;
  UILabel *l = [[UILabel alloc] initWithFrame:CGRectMake(20, 80, 360, 40)];
  l.text = mode(); l.textColor = UIColor.whiteColor; l.font = [UIFont boldSystemFontOfSize:28]; [self.view addSubview:l];
  UIView *wrap = [[UIView alloc] initWithFrame:CGRectMake(20, 380, 350, 50)];
  wrap.layer.borderWidth = 0; [self.view addSubview:wrap];
  _field = [[UITextField alloc] initWithFrame:wrap.bounds];
  _field.keyboardType = UIKeyboardTypeNumberPad; _field.keyboardAppearance = UIKeyboardAppearanceDark;
  _field.textContentType = UITextContentTypeOneTimeCode; _field.delegate = self; _field.textColor = UIColor.whiteColor;
  [_field addTarget:self action:@selector(changed) forControlEvents:UIControlEventEditingChanged];
  [wrap addSubview:_field];
  NSString *m = mode();
  if ([m hasPrefix:@"wrap"]) wrap.layer.opacity = [m substringFromIndex:4].floatValue;
  if ([m hasPrefix:@"field"]) _field.alpha = [m substringFromIndex:5].floatValue;
  if ([m isEqual:@"clear"]) { _field.textColor = UIColor.clearColor; _field.tintColor = UIColor.clearColor; }
  if ([m isEqual:@"none"]) _field.textContentType = nil;
}
- (void)viewDidAppear:(BOOL)a { [super viewDidAppear:a]; [_field becomeFirstResponder]; say([NSString stringWithFormat:@"%@ first responder %d", mode(), _field.isFirstResponder]); }
- (void)changed { say([NSString stringWithFormat:@"%@ holds %@", mode(), _field.text]); }
@end
@interface App : UIResponder <UIApplicationDelegate> @property(nonatomic) UIWindow *window; @end
@implementation App
- (BOOL)application:(UIApplication *)a didFinishLaunchingWithOptions:(NSDictionary *)o {
  self.window = [[UIWindow alloc] initWithFrame:UIScreen.mainScreen.bounds];
  self.window.rootViewController = [Root new]; [self.window makeKeyAndVisible];
  if (NSProcessInfo.processInfo.environment[@"DUMP"]) dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 6 * NSEC_PER_SEC), dispatch_get_main_queue(), ^{ dump(); });
  return YES;
}
@end
int main(int c, char **v) { @autoreleasepool { return UIApplicationMain(c, v, nil, @"App"); } }
